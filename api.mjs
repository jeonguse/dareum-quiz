// 다름 아닌 우리 퀴즈 - 소감 저장 서버 (Netlify Functions + Netlify Blobs)
import { getStore } from "@netlify/blobs";

const PW = () => process.env.ADMIN_PASSWORD || "0000";
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clip = (v, n) => String(v ?? "").trim().slice(0, n);

async function all(store) {
  const { blobs } = await store.list();
  const out = await Promise.all(blobs.map(async b => {
    const v = await store.get(b.key, { type: "json" });
    return v ? { ...v, id: b.key } : null;
  }));
  return out.filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0));
}

export default async (req) => {
  const store = getStore({ name: "responses", consistency: "strong" });
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const [route, id] = parts;
  const isAdmin = req.headers.get("x-admin-password") === PW();

  try {
    // 워드클라우드용: 소감 글만 공개 (이름 제외)
    if (route === "responses" && req.method === "GET") {
      return json((await all(store)).map(r => ({ text: r.text })));
    }
    // 소감 저장
    if (route === "responses" && req.method === "POST") {
      const b = await req.json();
      const rec = {
        grade: clip(b.grade, 10), cls: clip(b.cls, 10), name: clip(b.name, 20),
        quiz: clip(b.quiz, 20), tries: Number(b.tries) || 0, dup: !!b.dup,
        text: clip(b.text, 400), at: Date.now()
      };
      if (!rec.name || rec.text.length < 1) return json({ error: "bad request" }, 400);
      const key = "r" + rec.at + Math.random().toString(36).slice(2, 7);
      await store.setJSON(key, rec);
      return json({ ok: true, id: key });
    }
    // 중복 참여 확인
    if (route === "check" && req.method === "POST") {
      const b = await req.json();
      const g = clip(b.grade, 10), c = clip(b.cls, 10), n = clip(b.name, 20);
      const dup = (await all(store)).some(r => r.grade === g && r.cls === c && r.name === n);
      return json({ dup });
    }
    // 관리자: 전체 기록
    if (route === "admin" && req.method === "GET") {
      if (!isAdmin) return json({ error: "unauthorized" }, 401);
      return json(await all(store));
    }
    // 관리자: 한 건 삭제 / 전체 초기화
    if (route === "responses" && req.method === "DELETE") {
      if (!isAdmin) return json({ error: "unauthorized" }, 401);
      if (id) { await store.delete(id); return json({ ok: true }); }
      const { blobs } = await store.list();
      await Promise.all(blobs.map(b => store.delete(b.key)));
      return json({ ok: true, deleted: blobs.length });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: "server error" }, 500);
  }
};

export const config = { path: "/api/*" };
