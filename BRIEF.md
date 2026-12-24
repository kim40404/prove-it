# BRIEF — prove-it

> A/B test skill, CLAUDE.md, atau file apa pun (MCP config, rules) di repo **milik user sendiri**.
> Hasil: pass rate, biaya, token, ukuran diff, waktu — dengan 95% confidence interval, verdict, dan badge SVG.
> Paket npm: `prove-it` · bin: `prove-it` · versi 0.1.0 · zero dependency · Node ≥ 18.17

## Status

| Hal | Status |
|---|---|
| Tes otomatis | ✅ 21/21 lulus di Linux & Windows lokal (2026-12-24; termasuk deteksi sub-folder non-git di dalam parent repo) |
| Demo end-to-end (`npm run demo`) | ✅ 16/16 run selesai pada 2026-12-24 (`minimal-diff` 100% vs `baseline` 63%, verdict `PROVEN`, `examples/demo/.prove-it/demo/report.html` & SVG badge terbentuk) |
| Eksperimen di git worktree sungguhan, hidden tests, cleanup | ✅ dites end-to-end dengan agent tiruan |
| Flag `claude -p` dan `codex exec` | ✅ dicek ke CLI aslinya (v terbaru); format JSON hasil `claude -p` dicek ke output nyata |
| Run dengan Claude/Codex yang login | ⚠️ Runner `command` terverifikasi end-to-end (2026-12-24); run nyata dengan akun/kredit Claude atau Codex kamu tetap perlu dijalankan manual sebelum launch |
| Windows / macOS | ✅ Windows lokal (Node v24.21.0, Git 2.55.0) lulus 21/21 + demo pada 2026-12-24; matrix CI Ubuntu/macOS/Windows siap jalan saat push |

## Arsitektur

| File | Isi |
|---|---|
| `src/config.js` | Load + validasi `prove-it.config.json` (semua error ditampilkan sekaligus) |
| `src/workspace.js` | Buat worktree terisolasi per run, strip CLAUDE.md/AGENTS.md/skills, pasang arm, hitung diff, restore hidden tests |
| `src/runners.js` | Runner `claude` (`--setting-sources project,local` agar `~/.claude` tidak bocor), `codex`, `command` |
| `src/run.js` | Orkestrasi: interleave arm, paralel, fail-fast kalau agent rusak, simpan `results.jsonl` |
| `src/stats.js` | Mean, Wilson CI, bootstrap CI ber-seed (reproducible), min 3 run per sisi |
| `src/analyze.js` | Verdict: PROVEN / MIXED / INCONCLUSIVE / WORSE / HURTS + headline |
| `src/report.js` | `report.html`, `report.md`, `summary.json`, `badge-*.svg` |
| `src/tasks.js` | `init --from-git N`: commit yang mengubah source + test → task ala SWE-bench |
| `examples/demo/` | Demo offline dengan agent simulasi (gratis) |

## Cara pakai & tes

```bash
npm test
npm run demo                     # buka examples/demo/.prove-it/demo/report.html
npx prove-it init --from-git 5 --verify "npm test" --skill DietrichGebert/ponytail/skills/ponytail
npx prove-it plan && npx prove-it run --runs 5
```

## Keamanan — yang perlu kamu tahu

- Agent dijalankan dengan **`--dangerously-skip-permissions`** di dalam worktree sementara. Worktree melindungi checkout user, **bukan** mesinnya: agent tetap bisa menjalankan perintah apa pun. README sudah memperingatkan; sarankan container/VM untuk skill yang tidak dipercaya. (Bagus dipasangkan dengan agentwall.)
- Biaya: runs = tasks × arms × runsPerArm. `plan` menampilkan jumlahnya; skill bawaan meminta konfirmasi user sebelum `run`.
- Hasil statistik jujur: < 3 run per sisi tidak pernah dianggap signifikan.

## Backlog

**P0**
1. Jalankan sungguhan: 3 task × 3 arm × 3 run dengan model murah di repo kecil milikmu. Cek parsing biaya/token, lama run, cleanup worktree di Windows.
2. Benchmark 10 skill populer → publikasikan **leaderboard** (konten viral utama). Simpan config + `results.jsonl` di repo agar bisa direproduksi.

**P1**
3. `--resume` untuk melanjutkan run yang terputus (baca `results.jsonl`).
4. Runner Cursor CLI dan Gemini CLI.
5. Paired analysis per task (lebih sensitif dari bootstrap tidak berpasangan).
6. Batas biaya: `--max-cost 5` hentikan run saat biaya kumulatif terlewati.

**P2**
7. GitHub Action "benchmark skill ini di setiap rilis". 8. Situs leaderboard di Vercel. 9. Arm `mcp` khusus (pasang `.mcp.json`).

## Prompt lanjutan untuk Claude Code

```
Baca BRIEF.md. Buat prove-it.config.json untuk repo ini dengan 3 task kecil, jalankan
`node bin/prove-it.js run --runs 3 --model <model murah>`, laporkan biaya dan hasil, perbaiki bug yang muncul.
```
