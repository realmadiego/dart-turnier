const T=require('./turnier.js'),A=require('assert');let ties=0,same=0;
for(let run=0;run<300;run++){const n=[8,16,23,30,32,37,40][run%7];let S=T.empty();Object.assign(S.cfg,T.suggest(n),{boards:1+run%7,bronze:run%2===0});
T.fill(T.start(S,Array.from({length:n},(_,i)=>'S'+i)));
const play=()=>{let c=0;for(;;){const M=T.model(S),L=S.live.filter(Boolean);if(!L.length)break;const ms=L.map(i=>T.matches(S,M).find(m=>m.id===i));const ps=ms.flatMap(m=>[m.a,m.b]);A.equal(new Set(ps).size,ps.length);
const m=ms[Math.random()*ms.length|0],f=Math.random()<.5,b=S.live.slice();S.res[m.id]={w:f?m.a:m.b,l:f?m.b:m.a,wl:(m.best+1)/2,ll:0,rest:1+Math.random()*300|0};T.fill(S);b.forEach((x,i)=>{if(x&&x!==m.id)A.equal(S.live[i],x)});c++;if(c===5&&S.phase==='group'&&run%5===0){T.add(S,'Spät');T.fill(S)}}return c};
const c=play();const M=T.model(S);A(M.g.every(m=>m.r));if(run%5)A.equal(c,T.estimate(n,S.cfg).games);
T.fill(T.startKo(S));A.equal(new Set(S.ko).size,S.cfg.ko);A(S.ko.every(Boolean));const G=id=>S.groups.findIndex(g=>g.includes(id));for(let i=0;i<S.ko.length;i+=2)if(G(S.ko[i])===G(S.ko[i+1]))same++;
A.equal(play(),S.cfg.ko-1+(S.cfg.bronze&&S.cfg.ko>2?1:0));A(T.model(S).rounds.at(-1)[0].r)}
console.log('300 ok, Gruppengegner Runde 1:',same);
for(const n of[30,32,36,40]){const c={...T.empty().cfg,...T.suggest(n)};console.log(n,c.groups,c.ko,JSON.stringify(T.estimate(n,c)))}
// Dreiergleichstand -> Restpunkte
let S=T.empty();S.players=[1,2,3].map(i=>({id:'p'+i,n:''+i}));S.groups=[['p1','p2','p3']];S.phase='group';const w=(a,b,r)=>S.res['g0_'+[a,b].sort().join('_')]={w:a,l:b,wl:1,ll:0,rest:r};w('p1','p2',50);w('p2','p3',20);w('p3','p1',90);console.log(T.table(S,T.model(S),0).map(x=>x.id+':'+x.rest+x.tie));
// Ausbullen zu dritt: erster Sieger bleibt vor dem zweiten
Object.values(S.res).forEach(r=>{r.rest=40});const rows=()=>T.table(S,T.model(S),0);A(rows().every(x=>x.tie));T.bull(S,'p2');T.bull(S,'p3');A.deepEqual(rows().map(x=>x.id),['p2','p3','p1']);A(rows().every(x=>!x.tie));
// QR-Code: Grösse je nach Länge, zu lange Adressen werden abgelehnt
const QR=require('./qr.js');A.equal(QR.matrix('https://a.ch/').length,21);A.equal(QR.matrix('x'.repeat(213)).length,57);A.equal(QR.matrix('x'.repeat(214)),null);console.log('Ausbullen und QR ok');
// Dart-Rechner
const R=require('./rechner.js'),d=(v,m=1)=>({v,m}),sp=(l,o)=>R.spiel({best:1,dbl:false,start:0,...o},l);
let x=sp([d(20,3),d(20,3),d(20,3),{s:100}]);A.deepEqual([x.rest,x.an,x.letzte,x.schnitt],[[321,401],0,[180,100],[180,100]]);
const bis=r=>[{s:180},{s:0},{s:180},{s:41},{s:141-r},{s:0}]; // Spieler 0 steht auf r, Spieler 1 auf 460
x=sp([...bis(40),d(20),d(20)]);A.deepEqual([x.sieger,x.rest],[0,[0,460]]);
x=sp([...bis(40),d(20),d(20)],{dbl:true});A.deepEqual([x.sieger,x.rest[0],x.an,x.letzte[0]],[null,40,1,'überworfen']);
x=sp([...bis(40),d(20,2)],{dbl:true});A.equal(x.sieger,0);x=sp([...bis(50),d(25,2)],{dbl:true});A.equal(x.sieger,0);
x=sp([...bis(40),d(19),d(20)],{dbl:true});A.deepEqual([x.rest[0],x.an],[40,1]);x=sp([...bis(10),d(5),d(6)]);A.deepEqual([x.rest[0],x.an],[10,1]);
x=sp([...bis(40),{s:40}],{best:3});A.deepEqual([x.sieger,x.legs,x.rest,x.an,x.neuesLeg],[null,[1,0],[501,501],1,true]);
A.deepEqual(R.weg(170,3,true),['T20','T20','Bull']);A.deepEqual(R.weg(169,3,true),[]);A.deepEqual(R.weg(180,3,false),['T20','T20','T20']);A.deepEqual(R.weg(40,2,true),['D20']);
A(R.pruefe(179,501,false));A(R.pruefe(181,501,false));A(R.pruefe(169,169,true));A.equal(R.pruefe(170,170,true),'');A.equal(R.pruefe(0,501,false),'');
for(let r=2;r<=170;r++)for(const dbl of[true,false]){const w=R.weg(r,3,dbl);if(w.length)A.equal(w.reduce((s,t)=>s+(t==='Bull'?50:{D:2,T:3}[t[0]]?{D:2,T:3}[t[0]]*t.slice(1):+t),0),r)}
// Acht Boards speichern gleichzeitig vom selben Stand aus: kein Resultat geht verloren
let B=T.empty();T.fill(T.start(Object.assign(B,{cfg:{...B.cfg,boards:8}}),Array.from({length:32},(_,i)=>'S'+i)));let srv=T.clone(B);const lv=B.live.slice();
lv.forEach((id,i)=>{const m=T.clone(B),g=T.model(B).g.find(q=>q.id===id);m.res[id]={w:g.a,l:g.b,wl:1,ll:0,rest:i+1};T.fill(m);srv=T.merge(B,m,srv)});
A.deepEqual(Object.keys(srv.res).sort(),lv.slice().sort());A.equal(srv.live.filter(Boolean).length,new Set(srv.live.filter(Boolean)).size);
{const M=T.model(srv),p=srv.live.filter(Boolean).flatMap(id=>{const m=M.g.find(q=>q.id===id);return[m.a,m.b]});A.equal(new Set(p).size,p.length)}
// Rückgängig nimmt nur die eigene Änderung zurück, Veraltetes aus einem alten Turnier wird verworfen
{const n=T.clone(srv);n.res[lv[0]].rest=99;const u=T.merge(n,srv,Object.assign(T.clone(n),{res:{...n.res,neu:{w:1}}}));A.equal(u.res[lv[0]].rest,srv.res[lv[0]].rest);A(u.res.neu)}
A.equal(T.merge(B,srv,T.start(T.clone(B),['a','b','c','d'])),null);console.log('Rechner und gleichzeitiges Speichern ok');
// Vorläufiger Baum: vor dem ersten Resultat leer, nach allen Gruppenspielen gleich wie der echte
{const S=T.empty();A(T.preview(S,T.model(S)).rounds[0].every(m=>!m.a&&!m.b));S.cfg.bronze=true;T.fill(T.start(S,Array.from({length:32},(_,i)=>'S'+i)));let M=T.model(S);A(T.preview(S,M).rounds[0].every(m=>!m.a&&!m.b));
const erg=m=>{S.res[m.id]={w:m.a,l:m.b,wl:1,ll:0,rest:7}};erg(M.g[0]);A.equal(T.preview(S,T.model(S)).rounds[0].flatMap(m=>[m.a,m.b]).filter(Boolean).every(x=>[M.g[0].a,M.g[0].b].includes(x)),true);
M.g.forEach(erg);const vor=T.preview(S,T.model(S));A(vor.third);T.startKo(S);A.deepEqual(vor.rounds[0].flatMap(m=>[m.a,m.b]),S.ko);console.log('Vorläufiger Baum ok')}
{const s=T.start(Object.assign(T.empty(),{cfg:{...T.empty().cfg,boards:3}}),Array.from({length:32},(_,i)=>'X'+i));T.fill(s);const[a,b]=s.live;A.deepEqual(Object.keys(s.seit).sort(),[...s.live].sort());s.seit[a]=1;s.seit[b]=2;
const m=T.clone(s),g=T.model(s).g.find(x=>x.id===a);m.res[a]={w:g.a,l:g.b,wl:1,ll:0,rest:5};T.fill(m);A(!m.seit[a]);A.equal(m.seit[b],2);const u=T.merge(s,m,s);A.equal(u.seit[b],2);A(!u.seit[a]);A.deepEqual(Object.keys(u.seit).sort(),u.live.filter(Boolean).sort());console.log('Zeit am Board ok')}
{const R=require('./rechner.js'),d={v:20,m:3},L=(th,o)=>R.spiel({best:1,dbl:false,start:0,...o},th).max;
A.deepEqual(L([d,d,d]),[1,0]);A.deepEqual(L([d,d]),[0,0]);A.deepEqual(L([{s:60},{s:180}]),[0,1]);A.deepEqual(L([{s:180},{s:1},{s:180},{s:1},d,d,d]),[2,0]);A.deepEqual(L([{s:180},{s:1},{s:141},{s:1},{s:180}]),[2,0]);
const b=T.start(T.empty(),['a','b','c','d','e','f','g','h']);A.equal(b.e180,null);const m=T.clone(b),f=T.clone(b);m.e180={p:'p1',t:5};f.e180={p:'p2',t:3};
A.equal(T.merge(b,m,f).e180.p,'p2');f.e180.t=9;A.equal(T.merge(b,m,f).e180.p,'p1');A.equal(T.merge(b,b,f).e180.p,'p2');const x=T.clone(m);x.e180=null;A.equal(T.merge(m,x,m).e180,null);console.log('180er ok')}
{const b=T.fill(T.start(Object.assign(T.empty(),{cfg:{...T.empty().cfg,boards:4}}),Array.from({length:32},(_,i)=>'Y'+i))),mit=(s,i)=>{const m=T.clone(s),g=T.model(s).g.find(x=>x.id===b.live[i]);m.res[g.id]={w:g.a,l:g.b,wl:1,ll:0,rest:9+i};return T.fill(m)};
let f=b;for(const i of[3,0,2,1]){const v=T.clone(f);f=T.ergaenze(b,mit(b,i),f);v.live.forEach((x,j)=>{if(j!==i)A.equal(f.live[j],x)})}A.equal(Object.keys(f.res).length,4);A.equal(new Set(f.live).size,4);A.equal(T.ergaenze(b,mit(b,0),f),null);console.log('Turnier-Code ok')}
// Jede Spielerzahl: Vorschlag ist fair, alle Spieler sind verteilt, aus jeder Gruppe kommen gleich viele weiter
for(let n=4;n<=64;n++){const S=T.empty();Object.assign(S.cfg,T.suggest(n));const f=T.fair(n,S.cfg);A(f.ok,'unfair '+n);A(f.max-f.min<=1);
T.fill(T.start(S,Array.from({length:n},(_,i)=>'Z'+i)));A.deepEqual(S.groups.map(g=>g.length),f.sizes);A.equal(new Set(S.groups.flat()).size,n);
const M=T.model(S);A.equal(M.g.length,T.estimate(n,S.cfg).games);M.g.forEach(m=>{S.res[m.id]=Math.random()<.5?{w:m.a,l:m.b,wl:1,ll:0,rest:9}:{w:m.b,l:m.a,wl:1,ll:0,rest:50}});T.startKo(S);
S.groups.forEach(g=>A.equal(S.ko.filter(x=>g.includes(x)).length,f.pro));const G=x=>S.groups.findIndex(g=>g.includes(x));if(S.groups.length>1)for(let i=0;i<S.ko.length;i+=2)A.notEqual(G(S.ko[i]),G(S.ko[i+1]))}
A.deepEqual([T.fair(31,T.suggest(31)).sizes,T.fair(29,T.suggest(29)).sizes],[[4,4,4,4,4,4,4,3],[4,4,4,4,4,3,3,3]]);A(!T.fair(31,{groups:7,ko:16}).ok);console.log('Jede Spielerzahl ok')
// Stand aus dem Netz: gültige bleiben gleich, Kennungen mit fremdem Inhalt fallen weg
{const s=T.fill(T.start(Object.assign(T.empty(),{name:'Cup <b>'}),Array.from({length:16},(_,i)=>'N&'+i)));A.deepEqual(T.sauber(T.clone(s)),s);const X='"><img src=x>',b=T.clone(s);b.tid=X;b.cfg.ko=X;b.res={[X]:{w:X}};b.live[0]=X;b.players[0].id=X;b.groups[0][0]=X;
const c=T.sauber(b);A(!JSON.stringify(c).includes('<img'));A.equal(c.name,'Cup <b>');for(const k of[null,1,'x',[],{players:5,res:7,cfg:null}])T.model(T.sauber(k));console.log('Prüfung fremder Stände ok')}

// Plauschgruppe: nie im K.-o., hält den Start nicht auf, spielt daneben weiter, laufende Spiele behalten ihr Board
for(let run=0;run<60;run++){const N=Array.from({length:24+run%9},(_,i)=>'Q'+i),X=N.slice(3,8+run%2),n=N.length-X.length;let S=T.empty();Object.assign(S.cfg,T.suggest(n),{boards:1+run%8,bronze:run%2===0});T.fill(T.start(S,N,X));
const xs=S.groups.at(-1);A(S.extra);A.equal(T.zahl(S),S.cfg.groups);A.deepEqual(xs.map(i=>S.players.find(p=>p.id===i).n).sort(),[...X].sort());A.deepEqual(S.groups.slice(0,-1).map(g=>g.length),T.fair(n,S.cfg).sizes);
const v=S.players.length;T.add(S,'Spät');A(!S.groups.at(-1).includes('p'+(v+1)));S.players.pop();S.groups.forEach(g=>{const i=g.indexOf('p'+(v+1));if(i>=0)g.splice(i,1)});T.fill(S);
const zug=(bis)=>{for(let c=0;c<900;c++){const M=T.model(S);if(bis(M))return;const L=S.live.filter(Boolean);A(L.length);const ms=T.matches(S,M),w=L[Math.random()*L.length|0],m=ms.find(x=>x.id===w);const ps=L.flatMap(i=>{const q=ms.find(x=>x.id===i);return[q.a,q.b]});A.equal(new Set(ps).size,ps.length);S.res[m.id]={w:m.a,l:m.b,wl:(m.best+1)/2,ll:0,rest:9};T.fill(S)}A.fail()};
zug(M=>M.g.every(m=>m.r||m.x));const offen=T.model(S).g.filter(m=>m.x&&!m.r).length,lx=S.live.filter(Boolean);A(lx.every(i=>T.model(S).g.find(m=>m.id===i).x));
T.fill(T.startKo(S));A(S.ko.every(i=>i&&!xs.includes(i)));A.equal(new Set(S.ko).size,S.cfg.ko);A(lx.every(i=>S.live.includes(i)));A.deepEqual(T.sauber(T.clone(S)),S);
A.equal(T.matches(S,T.model(S)).filter(m=>!m.r).length,S.cfg.ko-1+(S.cfg.bronze&&S.cfg.ko>2?1:0)+offen);zug(M=>T.matches(S,M).every(m=>m.r));A(T.model(S).rounds.at(-1)[0].r);A.equal(T.table(S,T.model(S),S.groups.length-1).reduce((a,x)=>a+x.w,0),X.length*(X.length-1)/2)}
console.log('Plauschgruppe ok');
