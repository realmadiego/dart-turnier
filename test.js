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
