import { createClient } from '@supabase/supabase-js';
const names={new:'Новый',accepted:'Принят',cooking:'Готовится',ready:'Готов',on_way:'У курьера',delivered:'Доставлен',cancelled:'Отменён'};
const send=(chat_id,text)=>fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id,text})});
export default async function handler(req,res){
  const secret=process.env.WEBHOOK_SECRET;
  const fromTg=req.headers['x-telegram-bot-api-secret-token']===secret, fromDb=req.headers['x-db-secret']===secret;
  if(!secret||(!fromTg&&!fromDb)) return res.status(401).end();
  const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY);
  if(fromTg){
    const m=req.body.message;
    if(m?.text){
      const code=m.text.match(/^\/start (\w+)/)?.[1];
      if(code){
        const{data}=await db.from('profiles').update({tg_chat_id:m.chat.id}).eq('tg_code',code).select();
        await send(m.chat.id,data?.length?'Готово! Сюда будут приходить статусы заказов.':'Код не найден.');
      } else {
        const{data:p}=await db.from('profiles').select('id').eq('tg_chat_id',m.chat.id).limit(1);
        const{data:o}=p?.length?await db.from('orders').select('id,status').eq('customer_id',p[0].id).order('id',{ascending:false}).limit(5):{data:null};
        await send(m.chat.id,o?.length?o.map(x=>`№${x.id}: ${names[x.status]}`).join('\n'):'Подключите бота по ссылке в разделе «Мои заказы» на сайте.');
      }
    }
  } else {
    const{type,record:o,old_record:old}=req.body;
    if(type==='INSERT'||o.status!==old?.status){
      const{data:s}=await db.from('shops').select('owner_id').eq('id',o.shop_id).single();
      const ids=[o.customer_id,s?.owner_id,o.courier_id].filter(Boolean);
      const{data:u}=await db.from('profiles').select('tg_chat_id').in('id',ids).not('tg_chat_id','is',null);
      await Promise.all((u||[]).map(x=>send(x.tg_chat_id,`Заказ №${o.id}: ${names[o.status]}`)));
    }
  }
  res.status(200).end();
}
