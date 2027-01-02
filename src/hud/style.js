/**
 * Interface style. In play: scribed instrument faces, thin ceramic linework on smoked glass. Red (--foe) is for enemies
 * and damage only, pale (--ally) for gates and places, brass for money and whatever is chosen, ember for the gun's heat. In menus: one riveted plate (`plate`), one mark for the chosen item (`.f.cur`, shared with the buy
 * list) and one strip of button prompts (`legend`).
 *
 * All sizes are in em; index.js sets the root size from the window, 16 px at 1920x1080. No text is smaller than 1.375em,
 * which is 22 px there.
 */
const BRUSHED = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='420' height='420'%3E%3Cfilter id='b' x='0' y='0' width='1' height='1'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.008 .55' numOctaves='3' seed='4' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .8 0 0 0 0 .86 0 0 0 0 .84 .5 0 0 0 -.17'/%3E%3C/filter%3E%3Cfilter id='s' x='0' y='0' width='1' height='1'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.012 .016' numOctaves='4' seed='9' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .02 0 0 0 0 .03 0 0 0 0 .03 1.9 0 0 0 -.86'/%3E%3C/filter%3E%3Crect width='420' height='420' filter='url(%23b)' opacity='.34'/%3E%3Crect width='420' height='420' filter='url(%23s)' opacity='.8'/%3E%3C/svg%3E")`;
const FASTENER = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 30 30'%3E%3Ccircle cx='15' cy='15' r='14' fill='%23101618'/%3E%3Cpath d='M3 21Q13 36 26 23' stroke='%23758278' stroke-width='1.2' fill='none'/%3E%3Ccircle cx='15' cy='15' r='11' fill='%2305090a'/%3E%3Cpath fill='%23425251' d='M7 11L15 6L23 11V19L15 24L7 19Z'/%3E%3Cpath fill='%23d7c198' d='M7 11L15 6L23 11L15 9Z'/%3E%3Cpath fill='%23212e31' d='M7 15L15 20L23 15V19L15 24L7 19Z'/%3E%3Cpath fill='%2305090a' d='M11 13L15 10L19 13V17L15 20L11 17Z'/%3E%3C/svg%3E")`;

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

/* Recess the four structural bolts into a folded rim. Cool light only
   strikes the top left lip, warmer reflections catch the return. */
.plate{position:relative;padding:2.7em 2.6em 2.6em;background:
linear-gradient(100deg,transparent,#eddfbbba 12%,#a1bdbd66 30%,transparent 61%) top .14em left / 100% .12em no-repeat,
linear-gradient(92deg,transparent 38%,#b7844342 74%,#ecbd7d88 92%,transparent) bottom .18em left / 100% .08em no-repeat,
radial-gradient(ellipse at 100% 100%,#86623432,transparent 34%),radial-gradient(ellipse at 0 95%,#4f8a7c2b,transparent 36%),
linear-gradient(155deg,#32444763,#121c1f99 44%,#0d1719a8),${BRUSHED},linear-gradient(168deg,#3b484c 0,#283337 34%,#1b2427 100%);
box-shadow:inset 0 0 0 .11em #0b1012,inset .18em .24em .04em #99bdb344,inset -.19em -.3em .08em #05090bba,inset .3em .39em .04em #405153,inset 0 0 2em #0a1113c4;
clip-path:polygon(1.1em 0,calc(100% - 1.1em) 0,100% 1.1em,100% calc(100% - 1.1em),calc(100% - 1.1em) 100%,1.1em 100%,0 calc(100% - 1.1em),0 1.1em)}
.plate::before,.plate::after{content:"";position:absolute;left:1em;right:1em;height:1.15em;
background:${FASTENER} left center / 1.1em 1.1em no-repeat,${FASTENER} right center / 1.1em 1.1em no-repeat,
linear-gradient(90deg,#79918b66,transparent 20%,transparent 63%,#6b81804d) center / calc(100% - 3.4em) .065em no-repeat;pointer-events:none}
.plate::before{top:.64em}.plate::after{bottom:.64em;opacity:.8}

/* The one mark for whatever is chosen, in every menu and in the buy list. */
.f,.opt{position:relative}
.f.cur,.opt.cur{background:linear-gradient(90deg,rgba(var(--tint),.4),rgba(var(--tint),.1))!important;box-shadow:inset .34em 0 0 var(--brass),inset 0 0 0 .09em rgba(var(--tint),.75);color:#fff!important}

.key{display:inline-grid;place-content:center;min-width:1.6em;height:1.5em;padding:0 .4em;border-radius:.2em;background:linear-gradient(#e9e5d6,#bdb9a9);color:#161d20;box-shadow:0 .12em 0 #6e6b5f;font-weight:600;line-height:1;margin-right:.45em;text-shadow:none;font-style:normal;vertical-align:middle}
.key.pad{border-radius:1em}
.key+.key{margin-left:-.2em}

/* An icon punched into a brass tag. */
.stamp{display:grid;place-content:center;flex:none;width:2.1em;height:2.1em;color:#e0c28b;
background:linear-gradient(132deg,#342e21,#c8a66a 20%,#584d39 38%,#141c19 78%,#83704e);
clip-path:polygon(18% 0,82% 0,100% 18%,100% 82%,82% 100%,18% 100%,0 82%,0 18%)}
.stamp .g{width:1.94em;height:1.94em;stroke-width:1.8;background:linear-gradient(154deg,#1e2828d9,#1a1b14e3),${BRUSHED},#8a6632;
box-shadow:inset .02em .05em .13em #100d0a;clip-path:inherit;padding:.22em}
.stamp .g path{filter:drop-shadow(.02em .045em .02em #070d0e)}
.cur .stamp{color:#ffda8c;background:linear-gradient(136deg,#87673d,#ffe1a2 23%,#8d6434 59%,#c89652)}
.cur .stamp .g{background:linear-gradient(152deg,#634b2ee6,#201b16e6),${BRUSHED},#896834}
.card .stamp,.opt:not(.none) .stamp{background:linear-gradient(140deg,#d9bd8c,#a77f48 25%,#c7a16b 44%,#79562b 83%,#bba069);box-shadow:inset .06em .08em .04em #e3d1a7,inset -.09em -.11em .05em #50381d}
.opt.none .stamp .g{background:none}
.stamp path{filter:drop-shadow(0 .035em 0 #fce2a280)}

.wave{position:absolute;left:0;top:0;display:flex;align-items:center}
.wave .face{position:relative;width:6em;height:6em;z-index:1}
.wave .face canvas{position:absolute;inset:0}
.wave .n{position:absolute;inset:0;display:grid;place-content:center;font-size:2.2em;font-weight:600;letter-spacing:-.01em}
.wave .t{position:relative;margin-left:-1.6em;padding:.45em 2.6em .5em 2.5em;background:linear-gradient(90deg,var(--glass) 55%,transparent)}
.wave .t b{display:block;font-weight:600;font-size:1.5em;line-height:1.15}
.wave .t span{display:block;color:var(--dim);font-size:1.375em;line-height:1.2}

.alloy{position:absolute;right:0;top:.35em;text-align:right;padding:.25em .55em .35em 3em;background:linear-gradient(270deg,var(--glass) 55%,transparent)}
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

.back{position:absolute;border-radius:50%;box-shadow:inset .09em .12em .4em #030708,0 0 0 .1em #090e0f,0 .12em .36em #060b0b77}
.back::before{content:"";position:absolute;inset:-.14em;border-radius:50%;background:conic-gradient(#394846,#162222 27%,#a78753 39%,#283335 44%,#0a1012 60%,#606c66 73%,#decdad 89%,#394846);mask:radial-gradient(closest-side,transparent 95%,#000 96%)}
.faces{position:absolute;inset:0}
.hp{position:absolute;left:0;bottom:0;width:9em;height:7.6em}
.hp .back{left:.35em;top:.35em;width:8.3em;height:8.3em}
.hp canvas{position:absolute;left:0;top:0}
.back{background:linear-gradient(152deg,#a9d9e92c,transparent 46%,#01050731 47%),radial-gradient(ellipse at 32% 22%,#3b4b4bc9,#0b1316df 65%,#060a0cf7)}
.hp .back::before{inset:-.16em}
.hp .suit{position:absolute;left:3.2em;top:1.95em}.hp .suit .g{width:2.6em;height:2.6em;color:#b6d8c2}
.hp .num{position:absolute;left:0;right:0;top:4.35em;text-align:center}
.hp .num b{font-size:2.3em;font-weight:600}
/* In danger the whole dial turns red and glows in time with a pulse, without a change of size. */
.hp.low .back{background:rgba(112,8,16,.92);box-shadow:0 0 0 .16em var(--foe)}
.hp.low .back::after{content:"";position:absolute;inset:-.9em;border-radius:50%;border:.7em solid var(--foe);opacity:.25;animation:cwbeat .9s ease-out infinite}
.hp.low .suit .g,.hp.low .num b{color:#fff}
@keyframes cwbeat{0%{opacity:.75}70%,100%{opacity:.1}}

.arms{position:absolute;right:8.8em;bottom:0;display:flex;align-items:flex-end;gap:1.5em;padding:.5em 1.1em .3em 3em;transition:opacity .15s;background:linear-gradient(270deg,#10191bf5,#111c1bde 44%,transparent)}
.arms::before,.wave .t::before,.alloy::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,#b8b6a2 66%,#896939) top/100% .07em no-repeat,linear-gradient(90deg,transparent,#63736a) bottom/100% .09em no-repeat}
.wave .t::before{transform:scaleX(-1)}
.arms .gun{text-align:right}
.arms .gun .g{width:6.55em;height:2.6em;margin:0 0 .18em auto;color:var(--ink)}
.arms .gun b{font-weight:600;font-size:1.4em}
.arms .fl{display:flex;align-items:center;gap:.3em;font-size:1.7em;font-weight:600}
.arms .fl .g{width:1.35em;height:1.35em;color:var(--brass)}
.rack{position:absolute;right:8.6em;bottom:0;display:grid;gap:.07em;opacity:0;background:linear-gradient(153deg,#3b4946d9,#111b1cda 43%,#0d1316f7),${BRUSHED};padding:.16em;
clip-path:polygon(0 .7em,.7em 0,calc(100% - .7em) 0,100% .7em,100% calc(100% - .7em),calc(100% - .7em) 100%,.7em 100%,0 calc(100% - .7em));box-shadow:inset 0 .1em #b3a27b,inset 0 -.1em #786747}
.rack div{display:flex;align-items:center;gap:.5em;padding:.25em .6em;font-size:1.4em;color:var(--dim);background:linear-gradient(90deg,#060c0da8,#0e161665);box-shadow:inset 0 .06em #6b757055}
.rack .key{margin:0}.rack i:not(.key){width:1.6em}
.rack .g{width:3.75em;height:1.5em;stroke-width:1.1}.rack b{font-weight:600}
.rack .on .profile{color:var(--brass)}.cw .profile{filter:drop-shadow(0 .08em .06em #070b0c)}
.rack .on{color:#fff;background:linear-gradient(90deg,rgba(var(--tint),.42),#271c0fbc);box-shadow:inset .24em 0 var(--brass),inset 0 .05em #ecd0957c,inset 0 -.05em #ecc78b78}
.rack .on .profile{animation:cwseat .24s ease-out}.cw-calm .rack .on .profile{animation:none}
@keyframes cwseat{0%{transform:translateX(.48em)}55%{transform:translateX(-.09em)}100%{transform:none}}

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

.boss{position:absolute;left:50%;top:-.4em;width:36em;margin-left:-18em;padding:.22em 1.2em .55em;opacity:0;display:grid;
grid-template-columns:1fr 10em 1fr;grid-template-rows:3.45em 1em;align-items:center;
background:linear-gradient(109deg,#111c20d4,#1b292af7 53%,#0b1215eb);clip-path:polygon(.72em 0,calc(100% - .72em) 0,100% .72em,100% calc(100% - .72em),calc(100% - .72em) 100%,.72em 100%,0 calc(100% - .72em),0 .72em);
box-shadow:inset 0 .09em #d6d0b364,inset 0 -.14em #7b7768a3,inset 0 -.52em 1em #02070a95}
.boss .name{font-size:1.55em;font-weight:600}
.boss .bar{position:relative;grid-column:1/-1;grid-row:2;height:1em;background:#080d0e;box-shadow:0 .06em #d6d9bd6b,0 -.08em #06080a}
.boss .bar i{position:absolute;inset:.16em;background:linear-gradient(0deg,#0006,transparent 66%,#ffffff3b),var(--foe);transform-origin:0 50%}
.boss .bar i.lag{background:var(--ink);opacity:.55}
.boss .under{display:contents}
.boss .what,.boss .say{grid-area:1/3;font-size:1.4em;font-weight:600;text-align:right;white-space:nowrap}
.boss .call .what{display:none}
.boss .plates{grid-area:1/2;display:flex;justify-content:space-evenly;position:relative}
.boss .plates>div{position:relative;width:2.85em;height:2.9em;display:grid;place-content:center}
.boss .plates>div::before{content:"";position:absolute;inset:0 0 -.32em;background:linear-gradient(145deg,#b5b499,#44504b 20%,#0a1011 50%,#6c786e);clip-path:polygon(0 18%,22% 0,78% 0,100% 18%,100% 66%,72% 86%,72% 100%,28% 100%,28% 86%,0 66%)}
.boss .plates svg{position:relative;width:2.44em;height:2.6em;overflow:visible;display:block}
.boss .plates .damaged::after{content:"";position:absolute;bottom:-1.2em;left:.82em;width:1.25em;height:1.9em;background:#1d0e0a;clip-path:polygon(14% 0,54% 27%,46% 48%,86% 65%,44% 100%,56% 68%,26% 54%,37% 31%)}
.boss .plates .broken::after{background:#e8d8b8}
.boss .plates .f_{transform-origin:50% 100%;transform-box:fill-box}
.boss .plates .x,.boss .plates .crack{stroke:#160f0c;stroke-width:2.5;fill:none;opacity:0}
.boss .plates .damaged .crack{opacity:1}
.boss .plates .broken{animation:cwshatter .27s ease-out}.cw-calm .boss .plates .broken{animation:none}
@keyframes cwshatter{0%{transform:scale(.77) rotate(-8deg)}52%{transform:scale(1.08) rotate(3deg)}100%{transform:none}}
.boss .plates .broken .shell{opacity:.18}.boss .plates .broken .x{opacity:1;stroke:#e8d8b8}
.boss .call .plates div:not(.broken) .f_{animation:cwcall .85s ease-in-out infinite alternate}
@keyframes cwcall{from{opacity:.74}to{opacity:1}}
.boss .say{display:none;color:var(--hot)}
.boss .call .say{display:block}

.centre{position:absolute;left:50%;top:50%;width:0;height:0}
.ret svg{position:absolute;left:0;top:0;width:.0625em;height:.0625em;overflow:visible}
.ret path{fill:none;stroke-linecap:butt}
.ret .u{stroke:rgba(6,9,10,.92);stroke-width:6}
.ret .hit .u,.ret .weak .u{stroke-width:8.4;stroke:rgba(6,9,10,.95)}
.ret .o{stroke:#fff;stroke-width:2.6}
.ret .hullgate path:not(.d){vector-effect:non-scaling-stroke}.ret .hullgate .u{stroke-width:.375em}.ret .hullgate .o{stroke-width:.1625em}
.ret .d{fill:#fff;stroke:#050a0c;stroke-width:4.4;stroke-linejoin:round;paint-order:stroke}
.ret .hit .o{stroke:#fff;stroke-width:4}.ret .weak .o{stroke:var(--hot);stroke-width:4}
.ret .stop{position:absolute;left:0;top:0}.ret .stop .o{stroke:var(--ally);stroke-width:4.2}.ret .stop .u{stroke-width:10;stroke:rgba(6,9,10,.96)}
.ret .kill .o{fill:#fff;stroke:none}.ret .kill .u{fill:rgba(6,9,10,.95);stroke:rgba(6,9,10,.95);stroke-width:6;stroke-linejoin:round}
.heat{position:absolute;left:-5em;top:-5em;opacity:0}
.hot,.tip.line.vent,.dial .tag{background:linear-gradient(151deg,#36413ee8,#111919ef 45%,#0d1316fc),${BRUSHED};
clip-path:polygon(.53em 0,calc(100% - .53em) 0,100% .53em,100% calc(100% - .53em),calc(100% - .53em) 100%,.53em 100%,0 calc(100% - .53em),0 .53em);
box-shadow:inset 0 .1em #9fa195,inset 0 -.12em #7d7563,inset 0 0 0 .19em #090e0e}
.hot{position:absolute;left:0;top:10.4em;transform:translateX(-50%);display:flex;align-items:center;gap:.64em;padding:.37em .8em .44em;white-space:nowrap;color:#fff1d4;opacity:0}
.hot::before,.hot::after{content:"";width:.49em;height:1em;transform:skew(-15deg);border-inline:.16em solid currentColor;color:var(--ember)}
.hot b{font-size:1.5em;font-weight:600}
.hot{transition:opacity .09s ease-out}
.hot.limit b{font-size:1.4em;color:var(--hot)}
.dial{position:absolute;right:0;bottom:1.5em;width:7.4em;height:7.4em}
.dial .back{inset:.2em}
.dial canvas{position:absolute;inset:0}
.dial .needle{position:absolute;left:3.7em;top:3.7em;width:0;height:0}
.dial .needle i{position:absolute;left:-.105em;top:-2.79em;width:.21em;height:2.38em;background:var(--ink);box-shadow:0 0 .2em rgba(5,8,9,.9)}
.dial .needle i.glow{background:#ffd79a;box-shadow:0 0 .35em .12em var(--ember),0 0 1em .2em rgba(255,132,54,.7);opacity:0}
.dial .tag{position:absolute;left:50%;top:4.9em;transform:translateX(-50%);padding:.16em .52em .21em;font-size:1.375em;font-weight:600;white-space:nowrap;color:var(--brass);opacity:0}
.dial .tag.bad{color:#ffda93;box-shadow:inset 0 .09em var(--ember),inset 0 -.08em var(--ember)}
.dial .tag.cool{color:#b6d8c2}
.dial .tag.bad,.dial .tag.cool{animation:cwtag .18s ease-out}.cw-calm .dial .tag{animation:none}
@keyframes cwtag{from{translate:0 -.25em}to{translate:0 0}}
.dial .flash{position:absolute;inset:.1em;border-radius:50%;border:.2em solid var(--hot);opacity:0}
.dial .cue{position:absolute;left:0;right:0;top:4.46em;text-align:center;opacity:0;transition:opacity .12s}
.dial .cue .key{margin:0;font-size:1.375em;height:1.28em;min-width:1.42em;padding:0 .27em;box-shadow:0 .11em #726856,0 .05em 0 .17em #050a0a;white-space:nowrap}
.dial .cue .key{transition:transform .08s,box-shadow .1s}
.dial .cue.held .key{transform:translateY(.1em);color:#b6d8c2;background:#253736;box-shadow:inset 0 0 0 .08em #91ac99}
.dial .cue.wide{left:auto;right:.1em}
.dial .cue.wide .key{transform-origin:right center}
.dmg{position:absolute;left:0;top:0;opacity:0}
.dmg svg{position:absolute;left:-15em;top:-15em;width:30em;height:30em;overflow:visible}
.dmg path{fill:var(--foe)}
.dmg .u{fill:var(--dark);stroke:var(--dark);stroke-width:1.25;stroke-linejoin:round;opacity:.72}
.dmg .c{fill:none;stroke:#fff1de;stroke-width:.65;opacity:.84}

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

.prompt{position:absolute!important;left:min(50% + 24em,100% - 36.5em);bottom:10.2em;width:26em;padding:1.9em 1.2em 1.9em!important;opacity:0;text-shadow:none}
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
.prompt .keys{display:flex;gap:.6em;margin-top:.45em;font-size:1.4em;min-height:1.5em;flex-wrap:wrap}
.prompt .keys span{white-space:nowrap}
.prompt .track{height:.46em;margin-top:.88em;background:#090d0f;box-shadow:0 .08em 0 #7d8986,0 -.08em 0 #050809;overflow:hidden}
.prompt .hold{height:100%;background:linear-gradient(0deg,rgba(var(--tint),.74),var(--brass) 55%,#fff6d4);transform:scaleX(0);transform-origin:0 50%}
/* In a fight it is one line at the lower edge, where the hints are. */
.prompt.brief{left:50%;bottom:2.1em;width:max-content;translate:-50% 0;display:flex;align-items:center;gap:1.2em;padding:.3em 1em .45em!important;background:rgba(11,16,18,.86);box-shadow:none;clip-path:none}
.prompt.brief::before,.prompt.brief::after,.prompt.brief .hd,.prompt.brief .info{display:none}
.prompt.brief .opts,.prompt.brief .keys{margin:0}.prompt.brief .opt.cur{background:none!important;box-shadow:none}
.prompt.brief .track{position:absolute;left:0;right:0;bottom:0;height:.26em}

/* At the lower edge between the suit dial and the gun. In a fight it is one line; between waves it has room for a sentence. */
.tip{position:absolute;left:50%;bottom:2.1em;width:max-content;max-width:38em;padding:.5em 1.1em .6em;opacity:0;background:rgba(11,16,18,.86);box-shadow:inset 0 -.14em 0 var(--ink);translate:-50% 0;text-align:center}
.tip .do{display:flex;justify-content:center;gap:.2em 1.3em}
.tip b{font-size:1.5em;font-weight:600;line-height:1.35;white-space:nowrap}.tip .key{font-size:.9em}
.tip span{display:block;margin-top:.2em;font-size:1.4em;text-wrap:balance}
.tip.line{padding:.25em 1em .35em}.tip.line span{display:none}
.tip.line.vent{left:auto;right:max(2.3em,50% - 58em);bottom:11em;translate:none;min-width:7.4em;
padding:.44em .52em;color:var(--ink)}
.tip.line.vent b{font-size:1.375em}
.dial.lesson .key{background:linear-gradient(#f4e2c4,#d6ae68)}
.tip.warn{background:rgba(112,8,16,.94);box-shadow:inset 0 -.14em 0 var(--foe)}

.claim{position:absolute;left:50%;top:69%;transform:translateX(-50%);padding:.4em 1.1em .45em;font-size:1.7em;font-weight:600;white-space:nowrap;opacity:0;background:rgba(9,13,15,.86);box-shadow:inset 0 -.12em 0 var(--brass)}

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
.mk.saint .in svg{display:block;width:2.55em;height:2.75em;overflow:visible;filter:drop-shadow(0 .08em .06em #06090a)}
.mk.saint .in svg>path:first-child{stroke-width:5}
.mk.saint .in .crack{stroke:#160f0c;stroke-width:2.5;fill:none}
.mk.saint .in .x{display:none}
.mk.saint .lb{font-weight:600;color:var(--hot);background:#091114ef;box-shadow:inset 0 -.075em #ae8e53}
.mk.saint .ar{top:-1em}.mk.saint.below .ar{top:1em}
.mk.saint.below .lb{order:-1;margin:0 0 .2em}
.mk.saint .ar svg{width:5.4em;height:5.4em;left:-2.7em;top:-2.7em}
.mk.saint .ar path{fill:var(--hot)}
.mk .ar{position:absolute;left:0;top:0;opacity:0}
.mk .ar svg{position:absolute;width:4.6em;height:4.6em;left:-2.3em;top:-2.3em;overflow:visible}
.mk .ar path{fill:var(--ally);stroke:var(--dark);stroke-width:3;paint-order:stroke;stroke-linejoin:round}.mk.foe .ar path{fill:var(--foe)}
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
.perk .foot .item:not(.cur){background:linear-gradient(#2f3b3e,#131c20);box-shadow:inset 0 0 0 .07em rgba(var(--tint),.7),inset 0 .16em 0 #faffed1c}
.perk .foot .item::before{content:"↻";display:inline-block;color:var(--brass);margin-right:.5em;font:1.18em "Segoe UI Symbol",sans-serif}
.perk .lead{display:flex;justify-content:space-between;font-size:1.5em;margin:0 0 1em}.perk .lead b{font-weight:600;color:var(--brass);font-size:1.15em}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:1.2em}
.card{min-height:23em;padding:1.6em 1.5em 1.4em!important;background:rgba(8,12,14,.5)!important;display:flex!important;flex-direction:column;box-shadow:inset 0 0 0 .09em rgba(233,229,214,.2)}
.card .stamp{font-size:2.35em;margin-bottom:.55em}
.card .diagram{position:absolute;right:.9em;top:.7em;width:calc(100% - 8.35em);height:6.6em;pointer-events:none;
color:#a5c5b9;opacity:.76;filter:drop-shadow(0 .07em .02em #050c0c)}
.card.cur .diagram{color:#f3d292;opacity:.98}
.card .diagram .cut{fill:currentColor;fill-opacity:.16;fill-rule:evenodd;stroke-width:1.7}
.card::before{content:"";position:absolute;inset:.12em .15em auto .4em;height:7.18em;pointer-events:none;
background:repeating-linear-gradient(90deg,#c6dbcd0d 0,#c6dbcd0d 1px,transparent 1px,transparent 1.4em),
repeating-linear-gradient(#c6dbcd09 0,#c6dbcd09 1px,transparent 1px,transparent 1.4em),
linear-gradient(118deg,#57797725,#08111275);border-bottom:.075em solid #a5c5b939}
.card .stamp{position:relative}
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
.cw-calm .boss .call .plates div:not(.broken) .f_{animation:none}
`;
