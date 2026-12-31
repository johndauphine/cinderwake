/**
 * Interface style: scribed instrument faces. Thin ceramic linework on smoked glass, brass for value, ember only for
 * heat and danger. All sizes are in em; index.js sets the root size from the window, so everything scales together.
 */
export const CSS = `
.cw{--ink:#e9e5d6;--dim:#a9b0a8;--brass:#d9ac5c;--ember:#ff8436;--hot:#ffc36b;--calm:#a9c9b4;--foe:#ff6f3c;--ally:#d9ac5c;--glass:rgba(13,18,20,.62);
position:absolute;inset:0;overflow:hidden;color:var(--ink);font-family:"Bahnschrift","DIN Alternate","Roboto Condensed","Segoe UI",sans-serif;font-stretch:87%;line-height:1.25;user-select:none;-webkit-user-select:none;font-variant-numeric:tabular-nums}
.cw-safe .cw{--foe:#ffd23f;--ally:#6db7ff;--calm:#6db7ff}
.cw *{box-sizing:border-box}
.cw .g{width:1.5em;height:1.5em;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round;display:block;flex:none}
.cw-play{position:absolute;inset:0;text-shadow:0 0 .35em rgba(5,8,9,.95),0 .06em .12em rgba(5,8,9,.9)}
.cw.menu .cw-play{visibility:hidden}
.cw-safearea{position:absolute;top:2.1em;bottom:2.1em;left:50%;width:min(100vw - 4.6em,116em);transform:translateX(-50%)}
.cw canvas{display:block}
.abs{position:absolute}

.wave{position:absolute;left:0;top:0;display:flex;align-items:center;gap:.85em}
.wave .face{position:relative;width:5.4em;height:5.4em}
.wave .face canvas{position:absolute;inset:0}
.wave .n{position:absolute;inset:0;display:grid;place-content:center;font-size:2em;font-weight:600;letter-spacing:-.01em}
.wave .t b{display:block;font-weight:600;font-size:1.12em}
.wave .t span{display:block;color:var(--dim);font-size:.94em}

.alloy{position:absolute;right:0;top:.35em;text-align:right}
.alloy .v{display:flex;align-items:center;justify-content:flex-end;gap:.35em;font-size:1.85em;font-weight:600;color:var(--brass)}
.alloy .v .g{width:.95em;height:.95em;stroke-width:1.8}
.alloy .gain{position:absolute;right:0;top:2.55em;white-space:nowrap;font-size:1em;color:var(--ink);opacity:0}
.alloy .gain b{color:var(--brass);font-weight:600;margin-left:.45em}

.toasts{position:absolute;right:0;top:6.6em;width:20em;display:flex;flex-direction:column;align-items:flex-end;gap:.5em}
.toast{padding:.5em .8em .55em;background:var(--glass);border-right:.16em solid var(--brass);text-align:right;opacity:0}
.toast b{display:block;font-weight:600}
.toast span{color:var(--dim);font-size:.92em}
.toast.bad{border-color:var(--foe)}.toast.warn{border-color:var(--hot)}

.hp{position:absolute;left:0;bottom:0;width:8em;height:6.6em}
.hp canvas{position:absolute;left:0;top:0}
.hp .needle{position:absolute;left:4em;top:4em;width:0;height:0}
.hp .needle i{position:absolute;left:-.055em;top:-2.95em;width:.11em;height:3.35em;background:var(--ink);clip-path:polygon(50% 0,100% 12%,100% 100%,0 100%,0 12%)}
.hp .num{position:absolute;left:0;width:8em;top:4.75em;text-align:center;font-size:1em;font-weight:600}

.arms{position:absolute;right:0;bottom:0;display:flex;align-items:flex-end;gap:1.5em}
.arms .gun{text-align:right}
.arms .gun .g{width:5.4em;height:5.4em;margin:-1.5em 0 -.7em auto;stroke-width:.62;color:var(--ink)}
.arms .gun b{font-weight:600;font-size:1.06em}
.arms .fl{display:flex;align-items:center;gap:.3em;font-size:1.45em;font-weight:600}
.arms .fl .g{width:1.15em;height:1.15em;color:var(--brass)}

.top{position:absolute;left:50%;top:0;transform:translateX(-50%);text-align:center}
.clock{display:flex;flex-direction:column;align-items:center;opacity:0}
.clock .face{position:relative;width:5.6em;height:5.6em}
.clock .face canvas{position:absolute;inset:0}
.clock .n{position:absolute;inset:0;display:grid;place-content:center;font-size:2.05em;font-weight:600}
.clock .t{margin-top:.35em;font-size:1em}
.clock .t span{color:var(--dim)}
.boss{position:absolute;left:50%;top:.2em;width:38em;margin-left:-19em;opacity:0}
.boss .name{font-size:1.2em;font-weight:600;margin-bottom:.35em}
.boss .bar{position:relative;height:.62em;background:rgba(10,14,16,.72);box-shadow:0 0 0 .06em rgba(233,229,214,.5)}
.boss .bar i{position:absolute;inset:.13em;background:linear-gradient(90deg,#c9471a,#ff8436);transform-origin:0 50%}
.boss .bar i.lag{background:var(--ink);opacity:.55}
.boss .plates{display:flex;justify-content:center;gap:.9em;margin-top:.5em}
.boss .plates svg{width:2.1em;height:1.9em;overflow:visible}
.boss .plates path{fill:rgba(10,14,16,.7);stroke:var(--ink);stroke-width:1.6}
.boss .plates .f{fill:var(--hot);stroke:none;transform-origin:50% 100%;transform-box:fill-box}
.boss .plates .x{stroke:var(--foe);stroke-width:2;fill:none;opacity:0}
.boss .plates .broken .f{opacity:0}.boss .plates .broken .x{opacity:1}.boss .plates .broken .o{stroke:rgba(233,229,214,.35)}

.centre{position:absolute;left:50%;top:50%;width:0;height:0}
.ret svg{position:absolute;left:0;top:0;width:.0625em;height:.0625em;overflow:visible}
.ret path{fill:none;stroke-linecap:butt}
.ret .u{stroke:rgba(6,9,10,.75);stroke-width:4.2}
.ret .o{stroke:var(--ink);stroke-width:1.9}
.ret .d{fill:var(--ink);stroke:rgba(6,9,10,.7);stroke-width:1.2}
.ret .hit .o{stroke:#fff;stroke-width:2.4}.ret .weak .o{stroke:var(--hot);stroke-width:2.8}.ret .kill .o{stroke:var(--foe);stroke-width:3}
.dial{position:absolute;left:4.6em;top:3.5em;width:5.6em;height:5.6em}
.dial canvas{position:absolute;inset:0}
.dial .needle{position:absolute;left:2.8em;top:2.8em;width:0;height:0}
.dial .needle i{position:absolute;left:-.06em;top:-2.05em;width:.12em;height:1.5em;background:var(--ink);box-shadow:0 0 .2em rgba(5,8,9,.9)}
.dial .flash{position:absolute;inset:.1em;border-radius:50%;border:.2em solid var(--hot);opacity:0}
.dial .cue{position:absolute;left:0;right:0;top:3.75em;text-align:center;font-weight:600;font-size:1.05em;opacity:0}
.dmg{position:absolute;left:0;top:0;opacity:0}
.dmg svg{position:absolute;left:-15em;top:-15em;width:30em;height:30em;overflow:visible}
.dmg path{fill:var(--foe);stroke:rgba(6,9,10,.55);stroke-width:.5}

.hurt{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 72% 72% at 50% 50%,transparent 52%,rgba(120,26,6,.5) 84%,rgba(52,9,2,.86) 100%)}
.cold{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 62% 62% at 50% 46%,transparent 30%,rgba(9,15,18,.72) 78%,rgba(6,9,11,.95) 100%)}

.banner{position:absolute;left:0;right:0;top:21%;text-align:center;opacity:0}
.banner h2{margin:0;font-size:4.1em;font-weight:600;letter-spacing:.015em;line-height:1.05}
.banner p{margin:.45em auto 0;font-size:1.25em;color:var(--ink);max-width:36em}
.banner i{display:block;width:21em;height:.1em;margin:.75em auto 0;background:linear-gradient(90deg,transparent,var(--brass) 20%,var(--brass) 80%,transparent)}

.prompt{position:absolute;left:50%;bottom:9.5%;width:29em;margin-left:-14.5em;opacity:0;padding:.95em 1.1em 1em;background:rgba(13,18,20,.78);box-shadow:inset 0 0 0 .06em rgba(233,229,214,.2);text-shadow:none}
.prompt .hd{display:flex;justify-content:space-between;color:var(--dim);font-size:.96em}
.prompt .row{display:flex;align-items:center;gap:.8em;margin-top:.5em}
.prompt .row .g{width:2.3em;height:2.3em;color:var(--brass);stroke-width:1.2}
.prompt .row b{display:block;font-size:1.22em;font-weight:600}
.prompt .row span{display:block;color:var(--dim)}
.prompt .cost{margin-left:auto;font-size:1.4em;font-weight:600;color:var(--brass);white-space:nowrap}
.prompt .poor{color:var(--foe)}
.prompt .pips{display:flex;gap:.35em;margin-top:.75em}
.prompt .pips i{height:.16em;flex:1;background:rgba(233,229,214,.22)}.prompt .pips i.on{background:var(--ink)}
.prompt .keys{display:flex;gap:1.3em;margin-top:.7em}
.prompt .hold{position:absolute;left:0;right:0;bottom:0;height:.24em;background:var(--ember);transform:scaleX(0);transform-origin:0 50%}
.key{display:inline-grid;place-content:center;min-width:1.55em;height:1.55em;padding:0 .4em;border:.09em solid currentColor;border-radius:.22em;font-weight:600;font-size:.92em;margin-right:.45em;line-height:1}
.key.pad{border-radius:1em}

.downed{position:absolute;left:50%;top:70%;width:26em;margin-left:-13em;text-align:center;opacity:0}
.downed b{display:block;font-size:1.75em;font-weight:600}
.downed .bar{height:.3em;margin-top:.8em;background:rgba(233,229,214,.2)}
.downed .bar i{display:block;height:100%;background:var(--ember);transform-origin:50% 50%}

.mk{position:absolute;left:0;top:0;opacity:0;will-change:transform}
.mk .in{position:absolute;display:grid;justify-items:center;transform:translate(-50%,-50%)}
.mk svg.sh{width:1.9em;height:1.9em;overflow:visible}
.mk .sh path{stroke-width:1.7;fill:rgba(10,14,16,.6);stroke:var(--ally)}
.mk.foe .sh path{stroke:var(--foe)}.mk.foe .sh .solid{fill:var(--foe)}
.mk .sh .solid{fill:var(--ally);stroke:none}
.mk .ar{position:absolute;left:0;top:0;opacity:0}
.mk .ar svg{position:absolute;width:3.8em;height:3.8em;left:-1.9em;top:-1.9em;overflow:visible}
.mk .ar path{fill:var(--ally)}.mk.foe .ar path{fill:var(--foe)}
.mk .lb{margin-top:.1em;font-size:.9em;white-space:nowrap}

.scr{position:absolute;inset:0;opacity:0;visibility:hidden;text-shadow:none}
.scr.on{visibility:visible}
.scr button,.scr a,.scr .sl,.scr .scroll{pointer-events:auto}
.scr button,.scr a{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer;outline:none;text-decoration:none}
.scrim{position:absolute;inset:0;background:rgba(8,12,14,.8)}
.item{position:relative;display:block;width:100%;padding:.42em 0 .42em 1.2em!important;font-size:1.5em!important;color:var(--dim)!important}
.item::before{content:"";position:absolute;left:0;top:50%;width:.55em;height:.55em;margin-top:-.275em;background:var(--ember);transform:rotate(45deg) scale(0);transition:transform .14s}
.item.cur{color:var(--ink)!important}.item.cur::before{transform:rotate(45deg) scale(1)}
.item .kind{float:right;color:var(--dim);font-size:.72em;margin-top:.3em}

.title .veil{position:absolute;inset:0;background:linear-gradient(90deg,rgba(7,11,13,.86) 0,rgba(7,11,13,.6) 32%,rgba(7,11,13,0) 66%),linear-gradient(0deg,rgba(7,11,13,.6),transparent 30%)}
.title .cut{position:absolute;inset:0;background:#070b0d;opacity:0}
.title .col{position:absolute;left:max(6vw,calc(50vw - 54em));top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;width:46em}
.title svg.logo{width:46em;height:9.2em;overflow:visible;margin-left:-.2em}
.title .sub{color:var(--ink);font-size:1.25em;margin:.5em 0 2.1em;max-width:25em}
.title nav{width:22em}
.title .best{position:absolute;right:max(6vw,calc(50vw - 54em));bottom:3.4em;text-align:right;color:var(--dim)}
.title .best b{display:block;color:var(--ink);font-size:1.35em;font-weight:600}

.panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:58em;max-width:92vw;max-height:88vh;display:flex;flex-direction:column}
.panel h1{margin:0 0 .55em;font-size:2.6em;font-weight:600;letter-spacing:.005em}
.panel.slim{width:25em}
.scroll{overflow-y:auto;flex:1 1 auto;min-height:0;padding-right:1.2em;scrollbar-width:thin;scrollbar-color:var(--brass) transparent}
.foot{margin-top:1.1em;display:flex;gap:1.6em;align-items:center}
.foot .item{width:auto;font-size:1.25em!important}
.foot .hint{margin-left:auto;color:var(--dim)}
.group{margin:1.15em 0 .3em;color:var(--brass);font-weight:600;font-size:1.05em}.group:first-child{margin-top:0}
.row2{display:grid;grid-template-columns:1fr 17em 4.2em;align-items:center;gap:1.2em;width:100%;padding:.46em .8em!important;font-size:1.1em!important}
.row2.cur{background:rgba(233,229,214,.1)!important}
.row2 small{display:block;color:var(--dim);font-size:.84em}
.row2 .val{text-align:right;font-weight:600}
.sl{position:relative;height:1.5em;cursor:pointer}
.sl::before{content:"";position:absolute;left:0;right:0;top:50%;height:.12em;background:repeating-linear-gradient(90deg,rgba(233,229,214,.55) 0 .08em,transparent .08em 5%),rgba(233,229,214,.25)}
.sl i{position:absolute;left:0;top:50%;margin-top:-.62em;width:100%;height:1.24em;pointer-events:none}
.sl i::after{content:"";position:absolute;left:-.14em;top:0;width:.28em;height:100%;background:var(--ember)}
.pick{display:flex;gap:1.1em;color:var(--dim)}.pick b{font-weight:400;text-transform:capitalize}.pick b.on{color:var(--ink);font-weight:600;box-shadow:0 .14em 0 var(--ember)}

.ctl{display:grid;grid-template-columns:1fr 11em 11em;gap:.1em 1.2em;font-size:1.1em}
.ctl>*{padding:.36em 0;border-bottom:.06em solid rgba(233,229,214,.14)}
.ctl .h{color:var(--brass);font-weight:600}

.cred{padding:.7em .8em;border-bottom:.06em solid rgba(233,229,214,.14)}
.cred b{display:block;font-size:1.15em;font-weight:600}
.cred span{display:block;color:var(--dim)}
.cred .ln{display:block;width:fit-content;max-width:100%;margin:.12em -.4em 0;padding:.1em .4em!important;color:var(--brass)!important;overflow-wrap:anywhere}
.cred .ln.cur{background:rgba(233,229,214,.14)!important;box-shadow:inset .16em 0 0 var(--ember)}
.lic{white-space:pre-wrap;color:var(--dim);font-size:.96em;line-height:1.5;padding:.9em .8em;margin:0;font-family:inherit;max-width:52em}

.perks{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:66em;max-width:94vw}
.perks h1{margin:0 0 .2em;font-size:2.6em;font-weight:600}
.perks .lead{color:var(--dim);font-size:1.15em;margin:0 0 1.6em}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:1.2em}
.card{position:relative;min-height:20em;padding:1.5em 1.4em 1.4em!important;background:rgba(24,31,34,.94)!important;display:flex!important;flex-direction:column;box-shadow:inset 0 0 0 .07em rgba(233,229,214,.22)}
.card::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 .16em var(--ember);opacity:0;transition:opacity .12s}
.card.cur::after{opacity:1}
.card .g{width:4.6em;height:4.6em;stroke-width:.85;color:var(--brass);margin-bottom:1.5em}
.card b{font-size:1.65em;font-weight:600;line-height:1.1}
.card p{margin:.6em 0 0;font-size:1.12em;line-height:1.42;color:var(--ink)}
.card em{margin-top:auto;padding-top:1em;font-style:normal;color:var(--dim)}

.sum .big{font-size:1.35em;margin:-.3em 0 1.4em;max-width:34em}
.sum .cols{display:grid;grid-template-columns:1.15fr 1fr;gap:3em}
.sum dl{display:grid;grid-template-columns:1fr auto;margin:0;font-size:1.12em}
.sum dt,.sum dd{margin:0;padding:.4em 0;border-bottom:.06em solid rgba(233,229,214,.14)}.sum dt{color:var(--dim)}.sum dd{text-align:right;font-weight:600}
.sum .took{display:flex;flex-direction:column;gap:.55em}.sum .took div{display:flex;gap:.7em;align-items:center}.sum .took .g{color:var(--brass)}

.scores{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:1.6em 2em;background:rgba(13,18,20,.88);width:44em;opacity:0;text-shadow:none}
@media (prefers-reduced-motion:reduce){.item::before,.card::after{transition:none}}
`;
