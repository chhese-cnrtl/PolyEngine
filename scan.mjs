import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,appendFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {state,step,metrics,unit} from './engine.mjs'
import {catalog,usa,resolution,snapshot} from './sources.mjs'

const mode=process.argv[2]
if(mode==='backtest'){
  const s=state()
  const files=readdirSync('data/history').filter(f=>f.endsWith('.gz')).sort()
  if(!files.length)throw Error('No historical scans')
  for(const f of files){
    const {rows,now}=JSON.parse(gunzipSync(readFileSync('data/history/'+f)))
    step(s,rows,now)
  }
  console.log({scans:files.length,through:s.last,trades:s.live.trades,fees:s.live.fees,
    ...metrics(s.live),choices:s.choices})
  process.exit()
}
const probe=mode==='probe'
const s=existsSync('data/state.json')?JSON.parse(readFileSync('data/state.json')):state()
const errors={}
function report(e){
  const key=e.message.slice(0,100)
  errors[key]=(errors[key]||0)+1
}
const us=await usa().catch(e=>{report(e);return []})
console.log('US sample',us,errors)
const all=await catalog(probe)
console.log('International eligible',all.size)
const held=new Set([s.live,...Object.values(s.trials)].flatMap(a=>Object.keys(a.positions)))
function rotate(ids,key,n){
  if(!ids.length)return []
  const i=(s[key]||0)%ids.length
  s[key]=(i+n)%ids.length
  return ids.slice(i).concat(ids.slice(0,i)).slice(0,n)
}
const active=[...all.keys()].sort((a,b)=>Number(all.get(b).volume24hr||0)-Number(all.get(a).volume24hr||0))
const missing=Object.keys(s.observations).filter(id=>!all.has(id))
const ids=[...new Set([...held,...active.slice(0,40),
  ...rotate(active.slice(40),'cursor',120),...rotate(missing,'pending',60)])]
const rows=[]
for(let i=0;i<ids.length;i+=8){
  const batch=await Promise.all(ids.slice(i,i+8).map(async id=>{
    try{return await (all.has(id)?snapshot(all.get(id)):resolution(id))}
    catch(e){report(e)}
  }))
  rows.push(...batch.filter(Boolean))
  if(probe && (rows.some(m=>m.books)||i>=32))break
}
console.log('Snapshots and resolutions',rows.length,errors)
if(!rows.some(m=>m.books))throw Error('No verified books')
if(probe){
  console.log('International sample',rows.find(m=>m.books))
  if(!us.length)throw Error('No US sample')
  process.exit()
}
const now=Math.floor(Date.now()/1000)
const trades=step(s,rows,now)
mkdirSync('data/history',{recursive:true})
writeFileSync('data/history/'+now+'.json.gz',gzipSync(JSON.stringify({now,rows})))
writeFileSync('data/state.json',JSON.stringify(s))
if(trades.length)appendFileSync('data/trades.ndjson',trades.map(t=>JSON.stringify(t)+'\n').join(''))
const a=s.live
const stats=metrics(a)
const usd=x=>'$'+(x/unit).toFixed(5)
const date=t=>new Date(t*1000).toISOString()
const safe=x=>String(x).replace(/[^\p{L}\p{N} .,?!-]/gu,' ')
const lines=['# PolyEngine · Paper only','',date(now),'',
  '**'+(a.halted||'Simulation active')+'**','',
  'International · '+all.size+' eligible · '+rows.filter(m=>m.books).length+' quoted · '+Object.values(errors).reduce((a,b)=>a+b,0)+' request or quote skips',
  '', 'US · '+us.length+' catalog samples · observation only','',
  '| Account | USD |','|---|---:|',
  ...Object.entries({Cash:a.cash,Equity:stats.equity,Realized:a.realized,Unrealized:stats.unrealized,
    'Net P&L':stats.pnl,Fees:a.fees}).map(([k,v])=>'| '+k+' | '+usd(v)+' |'),
  '', 'ROI **'+stats.roiPercent.toFixed(4)+'%** · '+a.trades+' fills',
  '', '## Open positions','',
  ...Object.values(a.positions).map(x=>'- '+safe(x.title)+' · '+x.strategy+' · '+x.n+' × '+['YES','NO','PAIR'][x.k]+
    ' · '+usd(x.mark-x.cost)+' · marked '+date(x.asOf)+(x.asOf<now?' **STALE**':'')),
  '', '## Latest fills','',
  ...trades.map(t=>'- '+t.action+' '+t.side+' × '+t.shares+' · '+safe(t.title)+' · gross '+usd(t.gross)+' · fee '+usd(t.fees)),
  '', '## Strategy trials','',
  ...Object.entries(s.trials).map(([k,v])=>'- '+k+' · '+v.trades+' fills · '+usd(metrics(v).pnl)),
  '', 'Thresholds in millionths of USD per share: '+JSON.stringify(s.choices)]
writeFileSync('data/README.md',lines.join('\n')+'\n')
