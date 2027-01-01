/**
 * Interface style. In play: scribed instrument faces, thin ceramic linework on smoked glass. Red (--foe) is for enemies
 * and damage only, pale (--ally) for gates and places, brass for money and whatever is chosen, ember for the gun's heat. In menus: one riveted plate (`plate`), one mark for the chosen item (`.f.cur`, shared with the buy
 * list) and one strip of button prompts (`legend`).
 *
 * All sizes are in em; index.js sets the root size from the window, 16 px at 1920x1080. No text is smaller than 1.375em,
 * which is 22 px there.
 */
const BRUSHED = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='420' height='420'%3E%3Cfilter id='b' x='0' y='0' width='1' height='1'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.008 .55' numOctaves='3' seed='4' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .8 0 0 0 0 .86 0 0 0 0 .84 .5 0 0 0 -.17'/%3E%3C/filter%3E%3Cfilter id='s' x='0' y='0' width='1' height='1'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.012 .016' numOctaves='4' seed='9' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .02 0 0 0 0 .03 0 0 0 0 .03 1.9 0 0 0 -.86'/%3E%3C/filter%3E%3Crect width='420' height='420' filter='url(%23b)' opacity='.34'/%3E%3Crect width='420' height='420' filter='url(%23s)' opacity='.8'/%3E%3C/svg%3E")`;
const RIVETS = 'radial-gradient(circle .36em at 50% 50%,#a9b2ac 0,#6d7a7b 34%,#2c3639 72%,#0b1012 88%,transparent 100%)';

export const CSS = `
.cw{--ink:#e9e5d6;--dim:#bfc5bc;--brass:#e0b566;--tint:224,181,102;--ember:#ff8436;--hot:#ffc36b;--foe:#ff4b4b;--ally:#f1eee2;--dark:rgba(6,10,12,.92);--glass:rgba(11,16,18,.7);
position:absolute;inset:0;overflow:hidden;color:var(--ink);font-family:"Bahnschrift","DIN Alternate","Roboto Condensed","Segoe UI",sans-serif;font-stretch:87%;line-height:1.25;user-select:none;-webkit-user-select:none;font-variant-numeric:tabular-nums}
/* Colour-safe setting: danger yellow, and blue instead of brass, which would look like it. */
.cw-safe .cw{--foe:#ffd23f;--brass:#7fbcff;--tint:127,188,255}
.cw *{box-sizing:border-box}
.cw .g{width:1.5em;height:1.5em;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round;display:block;flex:none}
.cw .g .s{fill:currentColor;stroke:none;fill-rule:evenodd}
.cw-play{position:absolute;inset:0;text-shadow:0 0 .3em rgba(5,8,9,.95),0 .05em .1em rgba(5,8,9,.95)}
.cw.menu .cw-play{visibility:hidden}
.cw-safearea{position:absolute;top:2.1em;bottom:2.1em;left:50%;width:min(100vw - 4.6em,116em);transform:translateX(-50%)}
.cw canvas{display:block}
.abs{position:absolute}
.black{position:absolute;inset:0;background:#04070a;opacity:0}

/* A plate of ship's steel: brushed grain, a lit top edge, cut corners and a row of rivets above and below. */
.plate{position:relative;padding:2.7em 2.6em 2.6em;background:${BRUSHED},linear-gradient(168deg,#3b484c 0,#283337 34%,#1b2427 100%);
box-shadow:inset 0 0 0 .13em #0b1012,inset 0 .24em 0 rgba(214,226,218,.3),inset .2em 0 0 rgba(214,226,218,.1),inset 0 -.3em .1em rgba(0,0,0,.5);
clip-path:polygon(1.1em 0,calc(100% - 1.1em) 0,100% 1.1em,100% calc(100% - 1.1em),calc(100% - 1.1em) 100%,1.1em 100%,0 calc(100% - 1.1em),0 1.1em)}
.plate::before,.plate::after{content:"";position:absolute;left:1.4em;right:1.4em;height:1em;background:${RIVETS} 0 0/5.4em 1em round;pointer-events:none}
.plate::before{top:.62em}.plate::after{bottom:.62em}

/* The one mark for whatever is chosen, in every menu and in the buy list. */
.f,.opt{position:relative}
.f.cur,.opt.cur{background:linear-gradient(90deg,rgba(var(--tint),.4),rgba(var(--tint),.1))!important;box-shadow:inset .34em 0 0 var(--brass),inset 0 0 0 .09em rgba(var(--tint),.75);color:#fff!important}

.key{display:inline-grid;place-content:center;min-width:1.6em;height:1.5em;padding:0 .4em;border-radius:.2em;background:linear-gradient(#e9e5d6,#bdb9a9);color:#161d20;box-shadow:0 .12em 0 #6e6b5f;font-weight:600;line-height:1;margin-right:.45em;text-shadow:none;font-style:normal;vertical-align:middle}
.key.pad{border-radius:1em}
.key+.key{margin-left:-.2em}

/* An icon punched into a brass tag. */
.stamp{display:grid;place-content:center;flex:none;width:2.1em;height:2.1em;color:#1d160a;background:linear-gradient(155deg,#f0cf8e 0,#b98d47 42%,#6d5026 100%);box-shadow:inset 0 0 0 .1em rgba(50,34,10,.65),inset 0 .14em 0 rgba(255,240,205,.6);clip-path:polygon(18% 0,82% 0,100% 18%,100% 82%,82% 100%,18% 100%,0 82%,0 18%)}
.stamp .g{width:1.55em;height:1.55em;stroke-width:1.9;filter:drop-shadow(0 .05em 0 rgba(255,236,190,.65))}

.wave{position:absolute;left:0;top:0;display:flex;align-items:center}
.wave .face{position:relative;width:6em;height:6em;z-index:1}
.wave .face canvas{position:absolute;inset:0}
.wave .n{position:absolute;inset:0;display:grid;place-content:center;font-size:2.2em;font-weight:600;letter-spacing:-.01em}
.wave .t{margin-left:-1.6em;padding:.45em 2.6em .5em 2.5em;background:linear-gradient(90deg,var(--glass) 55%,transparent)}
.wave .t b{display:block;font-weight:600;font-size:1.5em;line-height:1.15}
.wave .t span{display:block;color:var(--dim);font-size:1.375em;line-height:1.2}

.alloy{position:absolute;right:0;top:.35em;text-align:right;padding:.25em .2em .35em 3em;background:linear-gradient(270deg,var(--glass) 55%,transparent)}
.alloy .v{display:flex;align-items:center;justify-content:flex-end;gap:.35em;font-size:2.1em;font-weight:600;color:var(--brass);line-height:1.15}
.alloy .v .g{width:.95em;height:.95em;stroke-width:1.8}
.gains{position:absolute;right:0;top:3.3em;display:flex;flex-direction:column;align-items:flex-end;gap:.12em}
.gains div{white-space:nowrap;padding:.05em .2em .1em 1.6em;background:linear-gradient(270deg,var(--glass) 60%,transparent);font-size:1.4em}
.gains b{display:inline-block;min-width:2.4em;color:var(--brass);font-weight:600;margin-left:.5em}
.gains .out b{color:var(--dim)}

.toasts{position:absolute;right:0;top:9.4em;width:27em;display:flex;flex-direction:column;align-items:flex-end;gap:.5em}
.toast{padding:.55em .9em .6em;background:rgba(11,16,18,.8);border-right:.24em solid var(--brass);text-align:right;opacity:0}
.toast b{display:block;font-weight:600;font-size:1.45em}
.toast span{display:block;color:var(--dim);font-size:1.375em}
.toast.bad{border-color:var(--foe)}.toast.warn{border-color:var(--hot)}

.back{position:absolute;border-radius:50%;background:rgba(9,13,15,.62);box-shadow:0 0 0 .07em rgba(233,229,214,.2)}
.faces{position:absolute;inset:0}
.hp{position:absolute;left:0;bottom:0;width:9em;height:7.6em}
.hp .back{left:.35em;top:.35em;width:8.3em;height:8.3em}
.hp canvas{position:absolute;left:0;top:0}
.hp .back{background:rgba(9,13,15,.8)}
.hp .suit{position:absolute;left:3.2em;top:1.95em}.hp .suit .g{width:2.6em;height:2.6em;color:#b6d8c2}
.hp .num{position:absolute;left:0;right:0;top:4.35em;text-align:center}
.hp .num b{font-size:2.3em;font-weight:600}
/* In danger the whole dial turns red and glows in time with a pulse, without a change of size. */
.hp.low .back{background:rgba(112,8,16,.92);box-shadow:0 0 0 .16em var(--foe)}
.hp.low .back::after{content:"";position:absolute;inset:-.9em;border-radius:50%;border:.7em solid var(--foe);opacity:.25;animation:cwbeat .9s ease-out infinite}
.hp.low .suit .g,.hp.low .num b{color:#fff}
@keyframes cwbeat{0%{opacity:.75}70%,100%{opacity:.1}}

.arms{position:absolute;right:8.2em;bottom:0;display:flex;align-items:flex-end;gap:1.5em;padding:.5em .5em .3em 3em;background:linear-gradient(270deg,var(--glass) 60%,transparent)}
.arms{transition:opacity .15s}
.arms .gun{text-align:right}
.arms .gun .g{width:5.8em;height:5.8em;margin:-1.7em 0 -.9em auto;stroke-width:.7;color:var(--ink)}
.arms .gun b{font-weight:600;font-size:1.4em}
.arms .fl{display:flex;align-items:center;gap:.3em;font-size:1.7em;font-weight:600}
.arms .fl .g{width:1.35em;height:1.35em;color:var(--brass)}
.rack{position:absolute;right:8.6em;bottom:0;display:grid;gap:.15em;opacity:0}
.rack div{display:flex;align-items:center;gap:.5em;padding:.25em .6em;font-size:1.4em;color:var(--dim);background:rgba(11,16,18,.78)}
.rack .key{margin:0}.rack i:not(.key){width:1.6em}
.rack .g{width:1.9em;height:1.5em;stroke-width:1.1}.rack b{font-weight:600}
.rack .on{color:#fff;background:linear-gradient(90deg,rgba(var(--tint),.46),rgba(50,38,18,.85));box-shadow:inset .24em 0 0 var(--brass)}

.top{position:absolute;left:50%;top:0;transform:translateX(-50%);text-align:center}
.clock{display:flex;flex-direction:column;align-items:center;opacity:0;transition:opacity .25s}
.clock .face{position:relative;width:5.6em;height:5.6em;z-index:1}
.clock .face canvas{position:absolute;inset:0}
.clock .n{position:absolute;inset:0;display:grid;place-content:center;font-size:2.2em;font-weight:600}
.clock .t{margin-top:-1.1em;padding:1.35em 4em .6em;white-space:nowrap;background:linear-gradient(90deg,transparent,rgba(11,16,18,.8) 16%,rgba(11,16,18,.8) 84%,transparent)}
.clock .t b{display:block;font-size:1.8em;font-weight:600;line-height:1.2}
.clock .t span{display:block;font-size:1.4em}
.clock .t .go{margin-top:.4em}.clock .key{height:1.3em}
.clock.free .face{display:none}.clock.free .t{margin-top:0;padding-top:.5em}

.boss{position:absolute;left:50%;top:-.4em;width:44em;margin-left:-22em;padding:.5em 1em .2em;opacity:0;background:rgba(9,13,15,.8)}
.boss .name{font-size:1.5em;font-weight:600;margin-bottom:.25em}
.boss .bar{position:relative;height:.75em;background:rgba(10,14,16,.8);box-shadow:0 0 0 .08em rgba(233,229,214,.6)}
.boss .bar i{position:absolute;inset:.14em;background:linear-gradient(90deg,#b3161f,var(--foe));transform-origin:0 50%}
.boss .bar i.lag{background:var(--ink);opacity:.55}
.boss .under{display:flex;justify-content:center;align-items:center;gap:1.2em;margin:.35em auto 0;width:max-content;padding:.4em 1em}
.boss .what{font-size:1.4em;font-weight:600}.boss .call .what{display:none}
.boss .plates{display:flex;gap:.9em}
.boss .plates svg{width:2.5em;height:2.25em;overflow:visible;display:block}
.boss .plates path{fill:rgba(10,14,16,.75);stroke:var(--ink);stroke-width:1.8}
.boss .plates .f_{fill:var(--hot);stroke:none;transform-origin:50% 100%;transform-box:fill-box}
.boss .plates .x{stroke:var(--foe);stroke-width:2.4;fill:none;opacity:0}
.boss .plates .broken .f_{opacity:0}.boss .plates .broken .x{opacity:1}.boss .plates .broken .o{stroke:rgba(233,229,214,.35)}
.boss .call .plates div:not(.broken){animation:cwcall .62s ease-in-out infinite alternate}
@keyframes cwcall{from{transform:scale(1)}to{transform:scale(1.18)}}
.boss .say{display:none;font-size:1.7em;font-weight:600;color:var(--hot);line-height:1.2}
.boss .call .say{display:block}

.centre{position:absolute;left:50%;top:50%;width:0;height:0}
.ret svg{position:absolute;left:0;top:0;width:.0625em;height:.0625em;overflow:visible}
.ret path{fill:none;stroke-linecap:butt}
.ret .u{stroke:rgba(6,9,10,.92);stroke-width:6}
.ret .hit .u,.ret .weak .u{stroke-width:8.4;stroke:rgba(6,9,10,.95)}
.ret .o{stroke:#fff;stroke-width:2.6}
.ret .hullgate path:not(.d){vector-effect:non-scaling-stroke}.ret .hullgate .u{stroke-width:.375em}.ret .hullgate .o{stroke-width:.1625em}
.ret .d{fill:#fff;stroke:rgba(6,9,10,.92);stroke-width:1.8;paint-order:stroke}
.ret .hit .o{stroke:#fff;stroke-width:4}.ret .weak .o{stroke:var(--hot);stroke-width:4}
.ret .kill .o{fill:#fff;stroke:none}.ret .kill .u{fill:rgba(6,9,10,.95);stroke:rgba(6,9,10,.95);stroke-width:6;stroke-linejoin:round}
.heat{position:absolute;left:-5em;top:-5em;opacity:0}
.hot{position:absolute;left:0;top:10.4em;transform:translateX(-50%);display:flex;align-items:center;padding:.2em .7em .25em;white-space:nowrap;background:#a8310a;box-shadow:0 0 0 .1em #ffc36b;color:#fff;opacity:0}
.hot b{font-size:1.7em;font-weight:600}.hot .key{font-size:1.45em;margin:0 .4em}.hot.venting .key,.hot.venting .key+b{display:none}
.dial{position:absolute;right:0;bottom:1.5em;width:7.4em;height:7.4em}
.dial .back{inset:.2em}
.dial canvas{position:absolute;inset:0}
.dial .needle{position:absolute;left:3.7em;top:3.7em;width:0;height:0}
.dial .needle i{position:absolute;left:-.08em;top:-2.7em;width:.16em;height:2em;background:var(--ink);box-shadow:0 0 .2em rgba(5,8,9,.9)}
.dial .needle i.glow{background:#ffd79a;box-shadow:0 0 .35em .12em var(--ember),0 0 1em .2em rgba(255,132,54,.7);opacity:0}
.dial .tag{position:absolute;left:50%;top:4.9em;transform:translateX(-50%);padding:.02em .5em .08em;font-size:1.4em;font-weight:600;white-space:nowrap;color:var(--brass);background:rgba(9,13,15,.82);opacity:0}
.dial .tag.bad{color:#fff;background:#a8310a;box-shadow:0 0 0 .07em #ffc36b}
.dial .flash{position:absolute;inset:.1em;border-radius:50%;border:.2em solid var(--hot);opacity:0}
.dial .cue{position:absolute;left:0;right:0;top:4.5em;text-align:center;opacity:0}
.dial .cue b{font-weight:600;font-size:1.5em}
.dmg{position:absolute;left:0;top:0;opacity:0}
.dmg svg{position:absolute;left:-15em;top:-15em;width:30em;height:30em;overflow:visible}
.dmg path{fill:var(--foe)}
.dmg .u{fill:var(--dark);stroke:var(--dark);stroke-width:4;stroke-linejoin:round}
.dmg .c{fill:none;stroke:#fff1de;stroke-width:1.1}

.rim{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 72% 72% at 50% 50%,transparent 64%,rgba(150,12,20,.4) 78%,rgba(70,4,10,.9) 98%);box-shadow:inset 0 0 2.4em .5em rgba(120,8,16,.75)}
.hurt{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 72% 72% at 50% 50%,transparent 62%,rgba(126,10,16,.45) 84%,rgba(52,3,7,.86) 100%)}
.cold{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse 62% 62% at 50% 46%,transparent 30%,rgba(9,15,18,.72) 78%,rgba(6,9,11,.95) 100%)}

/* It takes the header's place at the top, and the clock and task come up after it. */
.banner{position:absolute;left:50%;top:1.6em;width:52em;margin-left:-26em;padding:.6em 0 .8em;text-align:center;opacity:0;background:linear-gradient(90deg,transparent,rgba(9,13,15,.78) 20%,rgba(9,13,15,.78) 80%,transparent)}
.banner h2{margin:0;font-size:3em;font-weight:600;letter-spacing:.015em;line-height:1.05}
.banner p{margin:.2em auto 0;font-size:1.45em;color:var(--ink);max-width:31em;line-height:1.2;text-wrap:balance}
.banner p:empty{display:none}
.arrive{position:absolute;left:max(6vw,calc(50% - 50em));bottom:11em;padding:1.5em 7em 1.5em 2.2em;opacity:0;background:linear-gradient(90deg,rgba(9,13,15,.84) 55%,transparent);box-shadow:inset .5em 0 0 var(--ember)}
.arrive h2{margin:0;font-size:5.6em;font-weight:600;line-height:1;letter-spacing:.005em}
.arrive i{display:block;width:30em;height:.16em;margin:1em 0 .8em;background:linear-gradient(90deg,var(--ember),var(--hot) 45%,transparent)}
.arrive p{margin:0;font-size:1.7em}.arrive .from{color:var(--hot)}.arrive .from:empty{display:none}.arrive span{display:block;margin-top:.9em;font-size:1.4em;color:var(--dim)}
.arrival .cw-safearea>*:not(.boss),.arrival .centre,.arrival .prompt,.arrival .tip,.arrival .mk,.arrival .banner,.arrival .hurt,.arrival .rim{visibility:hidden}
.banner i{display:block;width:21em;height:.1em;margin:.4em auto 0;background:linear-gradient(90deg,transparent,var(--ink) 20%,var(--ink) 80%,transparent)}

.prompt{position:absolute!important;left:min(50% + 24em,100% - 36.5em);bottom:7.5em;width:26em;padding:1.9em 1.2em 1.9em!important;opacity:0;text-shadow:none}
.prompt .hd{display:flex;justify-content:space-between;align-items:baseline;font-size:1.5em;font-weight:600}
.prompt .hd span:last-child{color:var(--brass);font-size:.94em}
.opts{margin:.55em -.4em 0}
.opt{display:flex;align-items:center;gap:.6em;padding:.2em .5em .2em .6em;font-size:1.4em}
.opt .stamp{font-size:.82em}
.opt b{font-weight:600}
.opt .cost{margin-left:auto;font-weight:600;color:var(--brass);white-space:nowrap}
.opt.poor .cost{color:var(--dim)}
.opt.none{color:#8b9490}.opt.none .stamp{color:#0e0e0e;background:linear-gradient(155deg,#828282 0,#5a5a5a 42%,#343434 100%);box-shadow:inset 0 0 0 .1em rgba(22,22,22,.65),inset 0 .14em 0 rgba(149,149,149,.6)}.opt.none .stamp .g{filter:drop-shadow(0 .05em 0 rgba(147,147,147,.65))}
.opt.none.cur{color:#c4cac4!important;background:rgba(233,229,214,.09)!important;box-shadow:inset .34em 0 0 #7d8783,inset 0 0 0 .09em rgba(233,229,214,.3)}
.prompt .info{margin:.45em 0 0;font-size:1.4em;line-height:1.2;min-height:2.4em}
.prompt .info span{display:block}.prompt .info.poor>span:first-child{color:#fff}
.prompt .info .gain{display:grid;grid-template-columns:1fr 3.4em 4.4em;color:var(--dim)}.prompt .gain i,.prompt .gain em{font-style:normal;text-align:right}
.prompt .gain em{color:#fff;font-weight:600}.prompt .gain em::before{content:"►";font-size:.6em;color:var(--brass);margin-right:.7em;vertical-align:.15em}
.prompt .keys{display:flex;gap:1em;margin-top:.45em;font-size:1.4em;min-height:1.5em}
.prompt .hold{position:absolute;left:1.2em;right:1.2em;bottom:1.58em;height:.26em;background:var(--brass);transform:scaleX(0);transform-origin:0 50%}
/* In a fight it is one line at the lower edge, where the hints are. */
.prompt.brief{left:50%;bottom:2.1em;width:max-content;translate:-50% 0;display:flex;align-items:center;gap:1.2em;padding:.3em 1em .45em!important;background:rgba(11,16,18,.86);box-shadow:none;clip-path:none}
.prompt.brief::before,.prompt.brief::after,.prompt.brief .hd,.prompt.brief .info{display:none}
.prompt.brief .opts,.prompt.brief .keys{margin:0}.prompt.brief .opt.cur{background:none!important;box-shadow:none}
.prompt.brief .hold{left:0;right:0;bottom:0}

/* At the lower edge between the suit dial and the gun. In a fight it is one line; between waves it has room for a sentence. */
.tip{position:absolute;left:50%;bottom:2.1em;width:max-content;max-width:38em;padding:.5em 1.1em .6em;opacity:0;background:rgba(11,16,18,.86);box-shadow:inset 0 -.14em 0 var(--ink);translate:-50% 0;text-align:center}
.tip .do{display:flex;justify-content:center;gap:.2em 1.3em}
.tip b{font-size:1.5em;font-weight:600;line-height:1.35;white-space:nowrap}.tip .key{font-size:.9em}
.tip span{display:block;margin-top:.2em;font-size:1.4em;text-wrap:balance}
.tip.line{padding:.25em 1em .35em}.tip.line span{display:none}
.tip.warn{background:rgba(112,8,16,.94);box-shadow:inset 0 -.14em 0 var(--foe)}

.downed{position:absolute;left:50%;bottom:4.6em;width:40em;margin-left:-20em;padding:.9em 1.4em 1.2em;display:flex;align-items:center;gap:1.3em;opacity:0;background:rgba(9,13,15,.86);box-shadow:inset 0 0 0 .09em rgba(233,229,214,.28),inset .34em 0 0 var(--foe)}
.downed .sec{min-width:3.6em;text-align:center}
.downed .sec b{display:block;font-size:3.5em;font-weight:600;line-height:1;color:#fff}
.downed .sec span{display:block;font-size:1.375em;color:var(--dim)}
.downed .say b{display:block;font-size:2em;font-weight:600;line-height:1.15}
.downed .say span{display:block;font-size:1.45em}
.downed .bar{position:absolute;left:.34em;right:0;bottom:0;height:.32em;background:rgba(233,229,214,.2)}
.downed .bar i{display:block;height:100%;background:var(--foe);transform-origin:0 50%}

.mk{position:absolute;left:0;top:0;opacity:0;will-change:transform;transition:opacity .16s}
/* One that was counted into another goes at once, or both would show for a moment. */
.mk.off{transition:none}
.mk .in{position:absolute;display:grid;justify-items:center;transform:translate(-50%,-50%)}
.mk svg.sh{width:2.4em;height:2.4em;overflow:visible;display:block}
.mk .sh path{stroke-width:2;fill:rgba(8,12,14,.8);stroke:var(--ally);stroke-linejoin:round}
.mk .sh .u path{stroke:var(--dark);stroke-width:6;fill:var(--dark)}
.mk.foe .sh path{stroke:var(--foe)}.mk.foe .sh .u path{stroke:var(--dark)}
.mk .sh .solid{fill:var(--ally);stroke:none}.mk.foe .sh .solid{fill:var(--foe)}
.mk.saint svg.sh{width:4.6em;height:4.6em}.mk.saint .sh path{stroke:var(--hot);fill:#8d2206}.mk.saint .sh .u path{stroke:var(--dark)}.mk.saint .sh .solid{fill:#fff1de}
.mk.saint .lb{font-weight:600;color:var(--hot);background:rgba(9,13,15,.9)}
.mk .ar{position:absolute;left:0;top:0;opacity:0}
.mk .ar svg{position:absolute;width:4.6em;height:4.6em;left:-2.3em;top:-2.3em;overflow:visible}
.mk .ar path{fill:var(--ally);stroke:var(--dark);stroke-width:3;paint-order:stroke;stroke-linejoin:round}.mk.foe .ar path{fill:var(--foe)}.mk.saint .ar svg{width:8.4em;height:8.4em;left:-4.2em;top:-4.2em}.mk.saint .ar path{fill:var(--hot)}
.mk .lb{margin-top:.2em;padding:.05em .4em .1em;font-size:1.375em;white-space:nowrap;background:rgba(9,13,15,.74)}
.mk .lb:empty{display:none}

.scr{position:absolute;inset:0;opacity:0;visibility:hidden;text-shadow:none}
.scr.on{visibility:visible}
.scr [hidden]{display:none!important}
.scr button,.scr a,.scr .sl,.scr .scroll{pointer-events:auto}
.scr button,.scr a{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer;outline:none;text-decoration:none}
.scrim{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(6,10,12,.5),rgba(6,10,12,.82))}
.item{display:block;width:100%;padding:.4em .9em!important;font-size:1.65em!important;font-weight:600}
.item.off{color:#8b9490!important}

.title .veil{position:absolute;inset:0;background:linear-gradient(90deg,rgba(7,11,13,.8) 0,rgba(7,11,13,.5) 34%,rgba(7,11,13,0) 64%)}
.title .cut{position:absolute;inset:0;background:#070b0d;opacity:0}
.title .col{position:absolute;left:max(4vw,calc(50vw - 55em));top:0;bottom:3em;display:flex;flex-direction:column;justify-content:center;width:48em}
.title svg.logo{width:48em;height:9.6em;overflow:visible;margin-left:-.2em}
.title .sub{color:var(--ink);font-size:1.5em;margin:.4em 0 1.3em;max-width:25em;text-shadow:0 0 .3em rgba(5,8,9,.95)}
.title nav{width:27em}
.title .best{position:absolute;right:max(4vw,calc(50vw - 55em));bottom:6.4em;text-align:right;text-shadow:0 0 .3em #05080a,0 0 .3em #05080a}
.title .best b{display:block;font-size:1.7em;font-weight:600}
.title .best span{font-size:1.4em}

.panel{position:absolute!important;left:50%;top:47.5%;transform:translate(-50%,-50%);width:72em;max-width:94vw;max-height:86vh;display:flex;flex-direction:column}
.scr h1{margin:0 0 .4em;font-size:2.7em;font-weight:600;letter-spacing:.005em;line-height:1.1}
.panel.slim{width:32em}
/* The browser's own bar is hidden; "rail" is drawn beside the text whenever there is more of it, and the last line fades. */
.scrolls{position:relative;flex:0 1 auto;min-height:0;display:flex}
.scroll{overflow-y:auto;flex:1 1 auto;min-width:0;min-height:0;scrollbar-width:none}.scroll::-webkit-scrollbar{display:none}
.more>.scroll{padding-right:2.4em}
.rail{position:absolute;right:0;top:0;bottom:0;width:1em;background:rgba(4,8,10,.6);box-shadow:inset 0 0 0 .07em rgba(233,229,214,.28);opacity:0;pointer-events:none}
.more>.rail{opacity:1;pointer-events:auto;cursor:pointer}
.rail i{position:absolute;left:.14em;right:.14em;top:0;background:linear-gradient(90deg,#f0cf8e,#a87c38)}
.fadeout{position:absolute;left:0;right:1.4em;bottom:0;height:3.4em;background:linear-gradient(transparent,#1e282b);opacity:0;pointer-events:none;transition:opacity .12s}
.two{display:grid;grid-template-columns:1fr 1fr;gap:0 2.6em;align-items:start}
.settings .panel,.controls .panel{width:98em}
.hint{margin:-.2em 0 .7em;font-size:1.45em;color:var(--dim)}
.foot{margin-top:.9em;display:flex;gap:.8em;align-items:center}
.foot .item{width:auto;font-size:1.5em!important}
.group{margin:.8em 0 .2em;color:var(--brass);font-weight:600;font-size:1.45em}.group:first-child{margin-top:0}
.row2{display:grid;grid-template-columns:1fr 10.4em 2.9em;align-items:center;gap:.8em;width:100%;padding:.3em .8em!important;font-size:1.45em!important}
.row2 small{display:block;color:var(--dim);font-size:.95em}
.row2 .val{text-align:right;font-weight:600}
.sl{position:relative;height:1.4em;cursor:pointer}
.sl::before{content:"";position:absolute;left:0;right:0;top:50%;height:.3em;margin-top:-.15em;background:rgba(6,10,12,.8);box-shadow:inset 0 0 0 .05em rgba(233,229,214,.4)}
.sl i{position:absolute;left:0;top:50%;margin-top:-.55em;width:100%;height:1.1em;pointer-events:none}
.sl i::after{content:"";position:absolute;left:-.2em;top:0;width:.4em;height:100%;background:linear-gradient(90deg,#f0cf8e,#a87c38);box-shadow:0 0 0 .08em #0b1012}
.run{font-weight:600;padding:.05em .55em;box-shadow:inset 0 0 0 .07em var(--brass);color:var(--brass)}
.pick{display:flex;gap:.5em}.pick b{font-weight:600;text-transform:capitalize;padding:.05em .55em;color:var(--dim)}.pick b.on{background:linear-gradient(#e9e5d6,#c6c2b2);color:#161d20}

.ctl{font-size:1.4em}
.ctl .bind{display:grid;grid-template-columns:1.35fr 1.1fr .95fr;align-items:center;width:100%;min-height:1.72em;padding:.12em .5em;border-bottom:.05em solid rgba(233,229,214,.16)}
.bind b{font-weight:400}.bind.h,.bind.h b{color:var(--brass);font-weight:600}
.ctl .key{height:1.35em;margin-right:.3em}

@media (max-height:820px){.ctl .bind{min-height:1.5em;padding:0 .5em}.panel{max-height:90vh}.scr h1{margin-bottom:.15em}.foot{margin-top:.4em}}

.cred{padding:.7em .6em;border-bottom:.06em solid rgba(233,229,214,.16)}
.cred b{display:block;font-size:1.5em;font-weight:600}
.cred span{display:block;color:var(--dim);font-size:1.375em}
.cred .ln{display:block;width:fit-content;max-width:100%;margin:.1em -.5em 0;padding:.1em .7em!important;font-size:1.375em!important;color:var(--brass);overflow-wrap:anywhere}
.lic{white-space:pre-wrap;color:var(--dim);font-size:1.375em;line-height:1.45;padding:.6em .4em;margin:0;font-family:inherit;max-width:46em}

.perk .panel{width:84em}
.perk .lead{display:flex;justify-content:space-between;font-size:1.5em;margin:0 0 1em}.perk .lead b{font-weight:600;color:var(--brass);font-size:1.15em}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:1.2em}
.card{min-height:23em;padding:1.6em 1.5em 1.4em!important;background:rgba(8,12,14,.5)!important;display:flex!important;flex-direction:column;box-shadow:inset 0 0 0 .09em rgba(233,229,214,.2)}
.card .stamp{font-size:2.35em;margin-bottom:.55em}
.card b{font-size:2em;font-weight:600;line-height:1.1}
.card p{margin:.5em 0 0;font-size:1.45em;line-height:1.35;color:var(--ink)}
.card em{margin-top:auto;padding-top:.7em;font-style:normal;color:var(--brass);font-size:1.375em}

.sum .big{font-size:1.55em;margin:-.2em 0 .9em}
.sum .cols{display:grid;grid-template-columns:1.2fr 1fr;gap:2.4em}
.sum dl{display:grid;grid-template-columns:1fr auto;margin:0;font-size:1.42em;align-content:start}
.sum dt,.sum dd{margin:0;padding:.27em 0;border-bottom:.05em solid rgba(233,229,214,.16)}.sum dt{color:var(--dim)}.sum dd{text-align:right;font-weight:600}
.sum .took{display:flex;flex-direction:column;gap:.45em;font-size:1.42em}.sum .took>div{display:flex;gap:.7em;align-items:center}.sum .took .stamp{font-size:.8em}
.sum .took.many{display:grid;grid-template-columns:1fr 1fr;align-content:start;gap:.4em .8em}
.over .scrim{background:linear-gradient(270deg,rgba(6,10,12,.72) 0,rgba(6,10,12,.4) 45%,rgba(6,10,12,0) 72%)}
.over .panel{left:auto;right:max(3vw,calc(50vw - 58em));transform:translateY(-50%);width:58em}

/* Victory fills the screen: the hall behind it dimmed, one column, no plate. */
.won .scrim{background:linear-gradient(180deg,rgba(6,10,12,.86),rgba(6,10,12,.74) 50%,rgba(6,10,12,.94))}
.won .col{position:absolute;left:50%;top:0;bottom:4em;width:76em;max-width:92vw;transform:translateX(-50%);display:flex;flex-direction:column;justify-content:center}
.won h1{font-size:6em;margin:0 0 .15em}
.won .big{font-size:1.7em;margin:0 0 1.5em;max-width:40em}
.won .sum{display:flex;flex-direction:column;min-height:0}
.won .cols{padding-top:1.5em;border-top:.1em solid var(--brass)}

.scores{position:absolute!important;left:50%;top:50%;transform:translate(-50%,-50%);width:58em;opacity:0;text-shadow:none}

.legend{position:absolute;z-index:1;left:0;right:0;bottom:0;height:4em;display:flex;justify-content:center;align-items:center;opacity:0;visibility:hidden;background:linear-gradient(0deg,rgba(6,10,12,.94),rgba(6,10,12,.72));box-shadow:0 -.08em 0 rgba(233,229,214,.22)}
.legend span{font-size:1.4em;margin:0 1.1em;white-space:nowrap}
.cw.menu .legend{opacity:1;visibility:visible}
.cw-calm .hp.low .back::after{animation:none;opacity:.4}
.cw-calm .boss .call .plates div:not(.broken){animation-duration:1.6s}
`;
