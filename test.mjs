import {step,state,metrics,fee,unit} from './engine.mjs'
import {allowed,book} from './sources.mjs'
function eq(actual,expected){
  if(actual!==expected)throw Error(actual+' != '+expected)
}
function rejects(fn){
  try{fn()}catch{return}
  throw Error('expected rejection')
}
const market=(id='1',p=490000,r=0)=>({id,event:id,title:'Test',group:'test',min:5,
  rate:r,books:[p,p].map(x=>({bid:[x-10000,10],ask:[x,10]}))})
eq(fee(500000,5,.04),50000)
eq(allowed({question:'Bitcoin up?'}),false)
eq(allowed({question:'Election winner?'}),true)
rejects(()=>book({asset_id:'a',timestamp:0},'a',400))
const s=state()
eq(step(s,[market()],1)[0].strategy,'arb')
eq(metrics(s.live).unrealized,-100000)
eq(step(s,[{id:'1',payout:[0,unit]}],2)[0].profit,100000)
eq(metrics(s.live).roiPercent,.1)
rejects(()=>step(s,[],2))
eq(step(state(),[market('1',490000,.07)],1).length,0)
const v=state()
v.models.test={wins:25,total:30}
eq(step(v,[market('2',510000,.04)],1)[0].strategy,'value')
eq(step(v,[market('2',650000,.04)],2)[0].action,'SELL')
eq(metrics(v.live).pnl,v.live.realized)
eq(v.live.fees,96060)
const w=state()
step(w,[market('3',510000)],1)
eq(step(w,[market('3',600000)],901)[0].strategy,'swing')
const z=state()
step(z,Array.from({length:12},(_,i)=>market(String(i))),1)
eq(Object.keys(z.live.positions).length,6)
z.live.peak=130*unit
step(z,[],2)
eq(Boolean(z.live.halted),true)

const history=[
  [1,[market()]],
  [902,[{id:'1',payout:[unit,0]}]],
  [604801,[market('2')]]
]
const original=state(), replay=state()
const archive=JSON.stringify(history)
for(const [time,rows] of history)step(original,rows,time)
for(const [time,rows] of JSON.parse(archive))step(replay,rows,time)
eq(JSON.stringify(replay),JSON.stringify(original))
eq(replay.models.test.total,1)
eq(replay.live.cash,95200000)
eq(replay.live.fees,0)

const opt=state()
step(opt,[],1)
opt.trials.value50000.trades=20
opt.trials.value50000.cash+=unit
opt.trials.value50000.realized+=unit
step(opt,[],902)
eq(opt.choices.value,100000)
step(opt,[],604801)
eq(opt.choices.value,50000)
eq(allowed({question:'Up?',tags:[{label:'Crypto'}]}),false)
eq(book({asset_id:'1',timestamp:1000,bids:[{price:.3,size:5},{price:.4,size:6}],
  asks:[{price:.6,size:5}]},'1',1).bid[0],400000)
