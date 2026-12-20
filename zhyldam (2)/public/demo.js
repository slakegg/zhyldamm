// Демо без сервера: имитирует Supabase, данные лежат только в этом браузере
function fakeDB(){
 const get=(s,k)=>{try{return JSON.parse(s.getItem(k))}catch{return null}};
 const put=(s,k,v)=>{try{s.setItem(k,JSON.stringify(v))}catch{}};
 const item=(id,shop_id,name,price)=>({id,shop_id,name,price,available:true});
 const order=(id,status,extra)=>({id,status,customer_id:'customer',shop_id:1,courier_id:null,address:'Центр, ул. Абылай хана, 12',phone:'+7 700 000 00 00',note:'',pay:'cash',subtotal:4000,fee:400,created_at:new Date(Date.now()-36e5).toISOString(),order_items:[{name:'Лагман',qty:1},{name:'Манты (6 шт.)',qty:1}],...extra});
 let S=get(localStorage,'zhdemo')||{
  profiles:[['customer','Клиент Айгерим'],['shop','Владелец заведений'],['courier','Курьер Айдос'],['admin','Диспетчер']].map(([id,name])=>({id,name,role:id,tg_code:'demo'})),
  shops:SEED.shops,
  items:SEED.items,
  zones:[['Центр',400],['Северный',500],['Вокзал',600]].map(([name,fee],i)=>({id:i+1,name,fee,free_from:5000})),
  orders:[order(1,'delivered',{courier_id:'courier',done_at:new Date().toISOString()}),order(2,'new')]};
 const save=()=>put(localStorage,'zhdemo',S);
 const uid=()=>get(sessionStorage,'zhrole');
 const active=o=>!['delivered','cancelled'].includes(o.status);
 const rpc={
  create_order(a){const lines=a.cart.map(c=>({...S.items.find(i=>i.id===c.id),qty:c.qty})),z=S.zones.find(x=>x.id===a.zone);
   if(!lines.length||!a.addr||!a.tel)return'Добавьте блюда, укажите адрес и телефон';
   for(const s of new Set(lines.map(l=>l.shop_id))){const l=lines.filter(x=>x.shop_id===s),sum=l.reduce((n,x)=>n+x.price*x.qty,0);
    S.orders.push(order(S.orders.length+1,'new',{shop_id:s,address:z.name+', '+a.addr,phone:a.tel,note:a.comment,pay:a.method,subtotal:sum,fee:sum>=z.free_from?0:z.fee,created_at:new Date().toISOString(),order_items:l.map(x=>({name:x.name,qty:x.qty}))}))}},
  set_status({oid,st}){const o=S.orders.find(x=>x.id===oid),flow=['new','accepted','cooking','ready','on_way','delivered'];
   if(!active(o)||(st!=='cancelled'&&flow.indexOf(st)!==flow.indexOf(o.status)+1))return'Нельзя перескакивать статусы';
   o.status=st;if(st==='delivered')o.done_at=new Date().toISOString()},
  assign({oid,cid}){const c=cid||uid();if(S.orders.filter(o=>o.courier_id===c&&active(o)).length>=3)return'Уже 3 активных заказа';S.orders.find(x=>x.id===oid).courier_id=c},
  set_location({la,ln}){S.orders.filter(o=>o.status==='on_way').forEach(o=>{o.clat=la;o.clng=ln})}};
 function from(table){let f=[],patch,add,one,desc;
  const q={select:()=>q,limit:()=>q,order:(k,o)=>{desc=o&&o.ascending===false;return q},eq:(k,v)=>{f.push([k,v]);return q},single:()=>{one=true;return q},
   update:v=>{patch=v;return q},insert:v=>{add=v;return q},
   then(done){S=get(localStorage,'zhdemo')||S;const rows=S[table];
    if(add)rows.push({id:Math.max(0,...rows.map(r=>r.id))+1,available:true,is_open:true,...add});
    let out=rows.filter(r=>f.every(([k,v])=>String(r[k])===String(v)));
    if(patch)out.forEach(r=>Object.assign(r,patch));
    if(add||patch)save();
    if(table==='shops')out=out.map(s=>({...s,items:S.items.filter(i=>i.shop_id===s.id)}));
    if(table==='orders'){out=out.map(o=>({...o,shops:S.shops.find(s=>s.id===o.shop_id)}));
     if(uid()==='courier')out=out.filter(o=>o.courier_id==='courier'||(!o.courier_id&&['accepted','cooking','ready'].includes(o.status)))}
    if(desc)out=[...out].reverse();
    done({data:one?out[0]:out})}};
  return q}
 return{from,
  rpc:(name,args)=>{S=get(localStorage,'zhdemo')||S;const m=rpc[name](args);if(!m)save();return Promise.resolve({error:m?{message:m}:null})},
  auth:{getUser:async()=>({data:{user:uid()?{id:uid()}:null}}),signOut:async()=>put(sessionStorage,'zhrole',null)},
  as(role){put(sessionStorage,'zhrole',role)},
  reset(){try{localStorage.removeItem('zhdemo')}catch{}put(sessionStorage,'zhrole',null);location.reload()}}
}
