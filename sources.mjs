const gamma='https://gamma-api.polymarket.com'
const clob='https://clob.polymarket.com'
const us='https://gateway.polymarket.us/v1/markets?limit=5&active=true&closed=false'
export async function get(url){
  for(let attempt=0;attempt<3;attempt++){
    try{
      const res=await fetch(url,{signal:AbortSignal.timeout(12000)})
      if(!res.ok)throw Error(res.status+' '+url.slice(0,90))
      return await res.json()
    }catch(e){
      if(attempt===2)throw e
      await new Promise(r=>setTimeout(r,500*(attempt+1)))
    }
  }
}
export async function usa(){
  const data=await get(us)
  if(!data.markets?.some(m=>m.slug))throw Error('US catalog schema')
  return data.markets.map(m=>m.slug)
}
export function allowed(m){
  const labels=[m.question,m.slug,m.category,...(m.tags||[]).map(t=>t.label),
    ...(m.events||[]).map(e=>e.title)].join(' ')
  return !/\b(crypto\w*|bitcoin|ethereum|btc|eth|xrp|solana|sol|doge\w*|stablecoins?|altcoins?|blockchain|defi|memecoins?|token price|fdv|bnb|litecoin|cardano|satoshi|usdt|usdc)\b/i.test(labels)
}
const list=x=>Array.isArray(x)?x:JSON.parse(x)
export async function catalog(sample=false){
  let cursor='', pages=0
  const all=new Map()
  do{
    const data=await get(gamma+'/markets/keyset?active=true&closed=false&limit=500&include_tag=true'+
      (cursor?'&after_cursor='+encodeURIComponent(cursor):''))
    if(!Array.isArray(data.markets)||++pages>3000)throw Error('catalog pagination')
    for(const m of data.markets){
      if(!allowed(m)||!m.acceptingOrders||!m.enableOrderBook||
        !/^\d+$/.test(m.id)||!m.clobTokenIds||list(m.outcomes).join()!=='Yes,No')continue
      all.set(m.id,m)
    }
    if(pages%100===0)console.log('Pages',pages,'eligible',all.size)
    if(data.next_cursor && cursor===data.next_cursor)throw Error('repeated cursor')
    if(sample && all.size>=40)break
    cursor=data.next_cursor
  }while(cursor)
  if(!all.size)throw Error('empty eligible catalog')
  return all
}
export function book(b,id,now){
  if(b.asset_id!==id || !(Math.abs(Number(b.timestamp)/1000-now)<300))throw Error('stale or wrong book')
  const side=(rows,sign)=>{
    const best=rows.slice().sort((a,b)=>sign*(a.price-b.price))[0]
    const p=Math.round(Number(best?.price)*1e6), n=Math.floor(Number(best?.size))
    if(!(p>0&&p<1e6&&Number.isSafeInteger(n)&&n>=1))throw Error('empty book')
    return [p,n]
  }
  const bid=side(b.bids,-1), ask=side(b.asks,1)
  if(bid[0]>=ask[0])throw Error('crossed')
  return {bid,ask}
}
export async function snapshot(m){
  const ids=list(m.clobTokenIds)
  if(ids.length!==2||!ids.every(i=>/^\d+$/.test(i)))throw Error('tokens')
  const books=await Promise.all(ids.map(id=>get(clob+'/book?token_id='+id)))
  const now=Date.now()/1000
  const levels=books.map((b,i)=>book(b,ids[i],now))
  let rate=0
  if(m.feesEnabled!==false){
    const fd=m.feeSchedule || (await get(clob+'/clob-markets/'+encodeURIComponent(m.conditionId))).fd
    rate=Number(fd?.rate??fd?.r)
    if(!(rate>=0&&rate<=1&&Number(fd?.exponent??fd?.e)===1))throw Error('unknown fee curve')
  }
  const min=Math.ceil(Math.max(...books.map(b=>Number(b.min_order_size))))
  if(!(min>=1))throw Error('min size')
  const topic=m.category||m.tags?.[0]?.label||'general'
  const kind=/^will /i.test(m.question)?'will':'other'
  return {id:m.id,title:m.question,event:m.events?.[0]?.id||m.id,
    group:topic+'|'+kind,min,rate,books:levels}
}
export async function resolution(id){
  const m=await get(gamma+'/markets/'+id)
  if(!m.closed||m.umaResolutionStatus!=='resolved')return
  const payout=list(m.outcomePrices).map(x=>Math.round(Number(x)*1e6))
  if(payout.length===2&&payout.every(x=>[0,500000,1000000].includes(x))&&
    payout[0]+payout[1]===1e6)return {id,payout}
}
