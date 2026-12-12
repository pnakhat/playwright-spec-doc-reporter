/** Styles embedded in the exported behaviour-spec HTML (self-contained, light + dark + print). */
export function getDocExportStyles(): string {
  return `
:root{--bg:#fbfbfd;--card:#fff;--ink:#0f1222;--ink2:#474d66;--ink3:#7a8099;--line:#e7e8f0;--soft:#f3f3f9;
--acc:#4f46e5;--acc2:#7c3aed;--ok:#059669;--okb:#ecfdf5;--bad:#dc2626;--badb:#fef2f2;--skip:#64748b;--skipb:#f1f5f9;--fl:#b45309;--flb:#fffbeb;
--font:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Inter,Roboto,sans-serif;--mono:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#0b0d16;--card:#131626;--ink:#eef0fa;--ink2:#b3b8d1;--ink3:#7d839f;--line:#242840;--soft:#1a1e33;
--acc:#8b8cf8;--acc2:#b38cff;--ok:#34d399;--okb:rgba(52,211,153,.12);--bad:#f87171;--badb:rgba(248,113,113,.12);--skip:#94a3b8;--skipb:rgba(148,163,184,.12);--fl:#fbbf24;--flb:rgba(251,191,36,.12)}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:24px}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.65 var(--font);-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
.cover{position:relative;overflow:hidden;padding:72px 40px 56px;border-bottom:1px solid var(--line);
background:radial-gradient(1200px 400px at 10% -10%,color-mix(in srgb,var(--acc) 18%,transparent),transparent 60%),radial-gradient(900px 380px at 95% 0%,color-mix(in srgb,var(--acc2) 14%,transparent),transparent 60%)}
.cover-in{max-width:1180px;margin:0 auto}
.eyebrow{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--acc);
background:color-mix(in srgb,var(--acc) 10%,transparent);border:1px solid color-mix(in srgb,var(--acc) 25%,transparent);padding:4px 10px;border-radius:999px}
h1{font-size:clamp(32px,5vw,52px);line-height:1.05;letter-spacing:-.035em;margin:18px 0 10px;font-weight:800;
background:linear-gradient(120deg,var(--ink) 30%,var(--acc) 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:var(--ink2);margin:0 0 28px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.chip{font-size:12px;color:var(--ink2);background:var(--card);border:1px solid var(--line);padding:2px 9px;border-radius:999px}
.stats{display:flex;gap:12px;flex-wrap:wrap}
.stat{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 20px;min-width:120px;box-shadow:0 1px 2px rgba(15,18,34,.04)}
.stat b{display:block;font-size:26px;letter-spacing:-.02em;line-height:1.1}.stat span{font-size:12px;color:var(--ink3);text-transform:uppercase;letter-spacing:.08em;font-weight:600}
.stat-ring{display:flex;align-items:center;gap:12px}.ring{width:44px;height:44px;transform:rotate(-90deg)}
.ring circle{fill:none;stroke-width:4;stroke-linecap:round}.ring-bg{stroke:var(--soft)}.ring-fg{stroke:var(--ok)}
.layout{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:260px minmax(0,1fr);gap:48px;padding:40px}
.toc{position:sticky;top:24px;align-self:start;max-height:calc(100vh - 48px);overflow:auto;font-size:13.5px;padding-right:6px}
.toc input{width:100%;font:inherit;padding:9px 12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);margin-bottom:16px;outline:none}
.toc input:focus{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 18%,transparent)}
.toc ol{list-style:none;margin:0;padding:0}.toc>ol>li{margin-bottom:14px}
.toc-f{display:block;font-weight:700;color:var(--ink);margin-bottom:4px}
.toc li li a{display:flex;gap:8px;align-items:baseline;color:var(--ink3);padding:3px 0 3px 10px;border-left:2px solid var(--line);line-height:1.35}
.toc a:hover{color:var(--ink)}.toc a.on{color:var(--acc);border-left-color:var(--acc)}.toc-f.on{color:var(--acc)}
.dot{flex:none;width:7px;height:7px;border-radius:50%;transform:translateY(-1px)}
.dot.passed{background:var(--ok)}.dot.failed{background:var(--bad)}.dot.skipped{background:var(--skip)}.dot.flaky{background:var(--fl)}
.feature{margin-bottom:56px}
.feature-head{margin-bottom:20px}
.kicker{font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--acc)}
h2{font-size:28px;letter-spacing:-.025em;margin:4px 0 6px;line-height:1.2}
.lede{color:var(--ink2);font-size:16.5px;margin:0 0 10px;max-width:68ch}
.feature-meta{display:flex;gap:12px;align-items:center;font-size:12.5px;color:var(--ink3)}
code{font-family:var(--mono);font-size:12px;background:var(--soft);padding:2px 7px;border-radius:6px;color:var(--ink2)}
.scenario{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px 24px;margin:0 0 14px;
box-shadow:0 1px 2px rgba(15,18,34,.04);transition:border-color .15s,box-shadow .15s}
.scenario:hover{border-color:color-mix(in srgb,var(--acc) 35%,var(--line));box-shadow:0 8px 28px rgba(15,18,34,.06)}
.scenario:target{border-color:var(--acc);box-shadow:0 0 0 3px color-mix(in srgb,var(--acc) 16%,transparent)}
.scenario header{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}
h3{font-size:17px;margin:0;line-height:1.4;letter-spacing:-.01em;position:relative}
.anchor{position:absolute;left:-18px;color:var(--ink3);opacity:0;transition:opacity .15s}.scenario:hover .anchor{opacity:1}
.pill{flex:none;font-size:11.5px;font-weight:700;padding:3px 10px;border-radius:999px;letter-spacing:.02em}
.pill.passed{color:var(--ok);background:var(--okb)}.pill.failed{color:var(--bad);background:var(--badb)}
.pill.skipped{color:var(--skip);background:var(--skipb)}.pill.flaky{color:var(--fl);background:var(--flb)}
.desc{color:var(--ink2);font-style:italic;margin:6px 0 0}
.meta{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;align-items:center}
.tag{font-family:var(--mono);font-size:11.5px;color:var(--acc);background:color-mix(in srgb,var(--acc) 9%,transparent);padding:1px 8px;border-radius:6px}
.dur{font-size:12px;color:var(--ink3);margin-left:auto}
.steps{list-style:none;counter-reset:s;margin:16px 0 0;padding:0;position:relative}
.steps li{counter-increment:s;position:relative;padding:4px 0 10px 40px;color:var(--ink2)}
.steps li::before{content:counter(s);position:absolute;left:0;top:3px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;
font-size:11.5px;font-weight:700;background:var(--soft);color:var(--ink3);border:1px solid var(--line)}
.steps li:not(:last-child)::after{content:'';position:absolute;left:11.5px;top:29px;bottom:-1px;width:1px;background:var(--line)}
.steps li.ok::before{content:'\\2713';background:var(--okb);color:var(--ok);border-color:transparent}
.steps li.bad::before{content:'\\2715';background:var(--badb);color:var(--bad);border-color:transparent}
.steps li.bad{color:var(--bad)}
.shot{margin:12px 0 6px;max-width:760px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--soft);box-shadow:0 6px 24px rgba(15,18,34,.08)}
.shot img{display:block;width:100%;height:auto}
.steps li > span{display:block}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;margin-top:14px}.shots .shot{margin:0}
.empty{color:var(--ink3);text-align:center;padding:48px 0}
.foot{color:var(--ink3);font-size:12px;border-top:1px solid var(--line);padding-top:20px;margin-top:40px}
[hidden]{display:none!important}
@media (max-width:860px){.layout{grid-template-columns:1fr;padding:24px}.toc{position:static;max-height:none}.cover{padding:48px 24px 40px}}
@media print{body{background:#fff;font-size:12px}.toc,.anchor{display:none}.layout{display:block;padding:0}.cover{background:none;padding:0 0 20px}
h1{color:#000;background:none}.scenario{box-shadow:none}.shot{break-inside:avoid;box-shadow:none}.feature{break-before:auto}}
`;
}
