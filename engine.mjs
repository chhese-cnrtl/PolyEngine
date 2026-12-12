// Cash, fees and basis in millionths of USD. Whole shares only.
export const unit = 1e6
export const initial = () => ({
  cash:100*unit, peak:100*unit, fees:0, realized:0, positions:{}, trades:0
})
export function state() {
  return {live:initial(), models:{}, observations:{}, previous:{}, trials:{},
    choices:{}, epoch:0, last:0}
}
export function fee(p,n,rate) {
  return Math.round(n*rate*p*(unit-p)/unit/10)*10
}
export function metrics(a) {
  let equity=a.cash, basis=0
  for(const x of Object.values(a.positions)){
    equity+=x.mark
    basis+=x.cost
  }
  const pnl=equity-100*unit
  if(pnl!==a.realized+equity-a.cash-basis) throw Error('ledger mismatch')
  return {equity,pnl,roiPercent:pnl/unit,unrealized:pnl-a.realized,basis}
}
const pair=(m,k)=>k===2?m.books:[m.books[k]]
function quote(m,k,n,buy) {
  let gross=0, fees=0
  for(const b of pair(m,k)){
    const [p,size]=buy?b.ask:b.bid
    if(size<n) return null
    gross+=n*p
    fees+=fee(p,n,m.rate)
  }
  return {gross,fees,net:buy?gross+fees:gross-fees}
}
function run(a,rows,now,choices,log){
  if(a.halted)return
  function fill(action,x,q){
    a.fees+=q.fees
    a.trades++
    if(log) log.push({now,action,id:x.id,title:x.title,strategy:x.strategy,
      side:['YES','NO','PAIR'][x.k],shares:x.n,gross:q.gross,fees:q.fees,
      profit:action==='BUY'?null:q.net-x.cost,cash:a.cash})
  }
  const sold=new Set()
  for(const x of Object.values(a.positions)){
    const m=rows.get(x.id)
    if(!m)continue
    const settled=m.payout!=null
    const gross=settled?x.n*(x.k===2?unit:m.payout[x.k]):0
    const q=settled?{gross,fees:0,net:gross}:quote(m,x.k,x.n,false)
    if(!q)continue
    x.mark=q.net
    x.asOf=now
    if(!settled && (x.k===2 || (q.net>x.cost*.85 && q.net<x.cost*1.12 &&
        now-x.opened<86400*7)))continue
    a.cash+=q.net
    a.realized+=q.net-x.cost
    delete a.positions[x.id]
    sold.add(x.id)
    fill(settled?'SETTLE':'SELL',x,q)
  }
  let {equity,basis}=metrics(a)
  a.peak=Math.max(a.peak,equity)
  if(equity<=a.peak*.85){a.halted='15% drawdown';return}
  for(const m of rows.values()){
    if(m.payout || sold.has(m.id) || a.positions[m.id] || m.closed)continue
    if(Object.keys(a.positions).length>=8)break
    if(Object.values(a.positions).some(x=>x.event===m.event))continue
    for(const [strategy,k,signal] of m.signals){
      const threshold=choices[strategy]
      if(threshold==null)continue
      const n=Math.max(5,m.min)
      const q=quote(m,k,n,true), exit=quote(m,k,n,false)
      if(!q || !exit || signal-q.net/n<threshold || q.net-exit.net>q.net*.08 ||
        q.net>Math.min(a.cash,equity*.06,equity*.30-basis))continue
      const x={id:m.id,event:m.event,title:m.title,strategy,k,n,cost:q.net,
        opened:now,mark:exit.net,asOf:now}
      a.positions[m.id]=x
      a.cash-=q.net
      basis+=q.net
      fill('BUY',x,q)
      break
    }
  }
}
const grid={arb:[100,1000],value:[50000,100000],swing:[15000,30000]}
export function step(s,input,now){
  if(now<=s.last)throw Error('unordered history')
  const rows=new Map(input.map(m=>[m.id,m]))
  if(rows.size!==input.length)throw Error('duplicate market')
  for(const m of rows.values()){
    const obs=s.observations[m.id]
    if(m.payout){
      if(obs){
        const model=s.models[obs.group]??={wins:0,total:0}
        model.wins+=m.payout[0]/unit
        model.total++
        delete s.observations[m.id]
      }
      continue
    }
    m.signals=[['arb',2,unit]]
    s.observations[m.id]??={group:m.group}
    const model=s.models[m.group]
    const prev=s.previous[m.id]
    const mid=m.books.map(b=>(b.ask[0]+b.bid[0])/2)
    for(const k of [0,1]){
      if(model?.total>=30){
        const yes=(model.wins+2)/(model.total+4)
        m.signals.push(['value',k,unit*(k?1-yes:yes)])
      }
      if(prev && now-prev.time<=3600 && mid[k]-prev.mid[k]>=30000)
        m.signals.push(['swing',k,Math.min(unit,mid[k]+(mid[k]-prev.mid[k])*.6)])
    }
    s.previous[m.id]={mid,time:now}
  }
  // Freeze each selection for a week. Rank only prior paper portfolios.
  const epoch=Math.floor(now/604800)
  for(const [name,levels] of Object.entries(grid)){
    for(const level of levels)s.trials[name+level]??=initial()
    if(!s.last || epoch!==s.epoch){
      const ranked=levels.map(level=>{
        const a=s.trials[name+level]
        return {level,score:metrics(a).pnl,count:a.trades,halt:a.halted}
      }).sort((a,b)=>b.score-a.score)
      const eligible=ranked.filter(x=>x.count>=20 && !x.halt)
      s.choices[name]=eligible.length?(eligible[0].score>0?eligible[0].level:null):levels[1]
    }
    for(const level of levels)run(s.trials[name+level],rows,now,{[name]:level})
  }
  const log=[]
  run(s.live,rows,now,s.choices,log)
  s.last=now
  s.epoch=epoch
  return log
}
