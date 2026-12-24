import 'dotenv/config';
import express from 'express';import http from 'node:http';import cors from 'cors';import helmet from 'helmet';import {Server} from 'socket.io';import {WebSocketServer} from 'ws';import {createAdapter} from '@socket.io/redis-adapter';import Redis from 'ioredis';
import {prisma} from './db.js';import authRoutes from './routes/auth.js';import matchRoutes from './routes/matches.js';import {auth} from './middleware/auth.js';import {ensureDemo,startSimulator} from './services/simulator.js';
import {nativeClients} from './services/nativeHub.js';
const app=express();const server=http.createServer(app);
const configuredOrigins=(process.env.CLIENT_ORIGIN||process.env.FRONTEND_URL||'http://localhost:5173').split(',').map(v=>v.trim()).filter(Boolean);
const io=new Server(server,{cors:{origin:configuredOrigins.includes('*')?'*':configuredOrigins,methods:['GET','POST']},transports:['websocket','polling']});
const origins=(process.env.CLIENT_ORIGIN||process.env.FRONTEND_URL||'http://localhost:5173').split(',').map(v=>v.trim()).filter(Boolean);
app.set('io',io);app.use(helmet());app.use(cors({origin:origins.includes('*')?undefined:origins}));app.use(express.json({limit:'20kb'}));
app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
app.get('/api/ready',async(_req,res)=>{try{await prisma.$queryRaw`SELECT 1`;res.json({status:'ready'});}catch(e){res.status(503).json({status:'not_ready',error:'Database unavailable'});}});
app.use('/api/auth',authRoutes);app.use('/api/matches',matchRoutes);
app.get('/api/me',auth,(req,res)=>res.json({user:req.user}));
io.on('connection',socket=>{
  const {matchId='demo',since='0'}=socket.handshake.query;
  socket.join(`match:${matchId}`);
  const lastSeq=Math.max(0,Number(since)||0);
  (async()=>{
    const high=await prisma.ball.aggregate({where:{matchId},_max:{seq:true}});
    const highWater=high._max.seq||0;
    const missed=await prisma.ball.findMany({where:{matchId,seq:{gt:lastSeq,lte:highWater}},orderBy:{seq:'asc'}});
    for(const ball of missed)socket.emit('ball',{type:'ball',...ball,replay:true});
  })().catch(e=>socket.emit('error',{message:'Could not replay missed deliveries'}));
});
// Required native WebSocket contract: ws://host:4000/ws?matchId=demo&since=42
const nativeWss = new WebSocketServer({noServer:true});
server.on('upgrade',(req,socket,head)=>{
  const pathname = new URL(req.url,'http://localhost').pathname;
  if(pathname !== '/ws') return; // Socket.IO handles its own /socket.io upgrades.
  nativeWss.handleUpgrade(req,socket,head,ws=>nativeWss.emit('connection',ws,req));
});
nativeWss.on('connection',(ws,req)=>{
  const url = new URL(req.url,'http://localhost');
  const matchId = url.searchParams.get('matchId') || 'demo';
  const since = Math.max(0,Number(url.searchParams.get('since')) || 0);
  const client = {ws,replaying:true,buffer:[],lastSeq:since};
  if(!nativeClients.has(matchId)) nativeClients.set(matchId,new Set());
  nativeClients.get(matchId).add(client);
  (async()=>{
    // Subscribe first, then establish a DB high-water mark to close the replay/live race.
    const high = await prisma.ball.aggregate({where:{matchId},_max:{seq:true}});
    const highWater = high._max.seq || 0;
    const missed = await prisma.ball.findMany({where:{matchId,seq:{gt:since,lte:highWater}},orderBy:{seq:'asc'}});
    for(const ball of missed){if(ws.readyState===1){ws.send(JSON.stringify({type:'ball',...ball,replay:true}));client.lastSeq=ball.seq;}}
    client.buffer.sort((a,b)=>a.seq-b.seq);
    for(const event of client.buffer){if(event.seq>client.lastSeq&&ws.readyState===1){ws.send(JSON.stringify(event));client.lastSeq=event.seq;}}
    client.buffer=[];client.replaying=false;
  })().catch(err=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'error',message:'Replay failed'}));console.error('Native WS replay error:',err.message);});
  ws.on('close',()=>nativeClients.get(matchId)?.delete(client));
});
async function main(){if(!process.env.JWT_SECRET)throw new Error('JWT_SECRET is required');await ensureDemo();if(process.env.REDIS_URL){try{const pub=new Redis(process.env.REDIS_URL),sub=pub.duplicate();await Promise.all([pub.ping(),sub.ping()]);io.adapter(createAdapter(pub,sub));console.log('Redis Socket.IO adapter enabled');}catch(e){console.warn('Redis unavailable; using single-instance Socket.IO:',e.message);}}startSimulator(io);const port=Number(process.env.PORT||4000);server.listen(port,()=>console.log(`Krikbuzz API listening on :${port}`));}
main().catch(e=>{console.error(e);process.exit(1);});
let shuttingDown=false;
async function shutdown(signal){
  if(shuttingDown)return;
  shuttingDown=true;
  console.log(`Shutdown started: ${signal}`);
  server.close(async()=>{
    io.close();
    await prisma.$disconnect();
    console.log('Shutdown complete');
    process.exit(0);
  });
  setTimeout(()=>process.exit(1),10000).unref();
}
process.on('SIGINT',()=>shutdown('SIGINT'));
process.on('SIGTERM',()=>shutdown('SIGTERM'));
