import { prisma } from '../db.js';
import { ballCommentary } from './ai.js';
import { broadcastNativeBall } from './nativeHub.js';
const pick = (a) => a[Math.floor(Math.random()*a.length)];
export async function ensureDemo() {
  await prisma.match.upsert({where:{id:'demo'},update:{},create:{id:'demo',title:'Krikbuzz Live Demo',teamA:'India',teamB:'Australia'}});
}
export async function createDelivery(matchId='demo', io) {
  let delivery, innings, legalCount, over, ballNo, legal;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const match = await tx.match.findUnique({where:{id:matchId}});
        if (!match) throw new Error(`Match ${matchId} not found`);
        const last = await tx.ball.findFirst({where:{matchId},orderBy:{seq:'desc'}});
        const seq = Math.max(match.nextSeq, last?.seq || 0) + 1;
        const prev = last ? await tx.ball.findMany({where:{matchId,innings:last.innings},orderBy:{seq:'asc'}}) : [];
        innings = last?.innings || 1;
        legalCount = prev.filter(b=>b.legal).length;
        if (legalCount >= 120) { innings++; legalCount=0; }
        over = Math.floor(legalCount/6);
        ballNo = legalCount%6+1;
        const wicket = Math.random() < 0.045;
        const runs = wicket ? 0 : pick([0,0,1,1,1,2,2,3,4,4,6]);
        legal = Math.random() > 0.035;
        const created = await tx.ball.create({data:{matchId,seq,innings,over,ball:ballNo,runs:runs+(legal?0:1),batterRuns:runs,extras:legal?0:1,wicket,legal}});
        await tx.match.update({where:{id:matchId},data:{nextSeq:seq}});
        return created;
      }, {isolationLevel:'Serializable',timeout:10000});
      delivery=result;
      break;
    } catch (error) {
      if (error.code !== 'P2034' || attempt === 2) throw error;
    }
  }
  const scoreBalls = await prisma.ball.findMany({where:{matchId,innings},orderBy:{seq:'asc'}});
  const score = {runs:scoreBalls.reduce((a,b)=>a+b.runs,0),wickets:scoreBalls.filter(b=>b.wicket).length,overs:`${Math.floor(scoreBalls.filter(b=>b.legal).length/6)}.${scoreBalls.filter(b=>b.legal).length%6}`};
  const event = {type:'ball',...delivery,score};
  // Publish the persisted delivery immediately. AI commentary is deliberately asynchronous.
  io.to(`match:${matchId}`).emit('ball',event);
  broadcastNativeBall(matchId,event);
  ballCommentary(delivery,score).then(async commentary=>{
    await prisma.ball.updateMany({where:{id:delivery.id,commentary:null},data:{commentary}});
    io.to(`match:${matchId}`).emit('commentary',{seq:delivery.seq,commentary});
  }).catch(e=>console.error('Commentary generation failed:',e.message));
  await scoreCompletedOvers(matchId,innings,over,ballNo,legalCount,io,legal);
  return event;
}
async function scoreCompletedOvers(matchId, innings, over, ballNo, legalCount, io, legal) {
  if (ballNo !== 6 || !legal) return;
  const rows = await prisma.prediction.findMany({where:{matchId,innings,over,scored:false}});
  if (!rows.length) return;
  const balls = await prisma.ball.findMany({where:{matchId,innings,over}});
  const total = balls.reduce((s,b)=>s+b.runs,0);
  const actual = total<=5?'0-5':total<=10?'6-10':'11+';
  for (const p of rows) {
    const buckets=['0-5','6-10','11+']; const distance=Math.abs(buckets.indexOf(p.bucket)-buckets.indexOf(actual));
    await prisma.prediction.update({where:{id:p.id},data:{points:distance===0?10:distance===1?3:0,scored:true}});
  }
  io.to(`match:${matchId}`).emit('leaderboard:update');
}
export function startSimulator(io) {
  const interval = Math.max(1000, Number(process.env.SIMULATOR_INTERVAL_MS || 2500));
  let busy=false;
  const timer=setInterval(async()=>{ if(busy)return; busy=true; try{await createDelivery('demo',io);}catch(e){console.error('Simulator error:',e.message);}finally{busy=false;} },interval);
  return ()=>clearInterval(timer);
}
