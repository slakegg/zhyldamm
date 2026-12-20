create table profiles(id uuid primary key references auth.users on delete cascade, name text, role text not null default 'customer' check(role in('customer','shop','courier','admin')), tg_code text unique default substr(md5(gen_random_uuid()::text),1,12), tg_chat_id bigint);
create table shops(id serial primary key, owner_id uuid references profiles, name text not null, address text, is_open boolean default true);
create table items(id serial primary key, shop_id int not null references shops on delete cascade, name text not null, price int not null check(price>0), available boolean default true);
create table zones(id serial primary key, name text, fee int not null, free_from int not null default 5000);
create table orders(id serial primary key, customer_id uuid not null references profiles, shop_id int not null references shops, courier_id uuid references profiles, status text not null default 'new', address text, phone text, note text, pay text check(pay in('cash','kaspi')), subtotal int, fee int, lat float, lng float, clat float, clng float, created_at timestamptz default now(), done_at timestamptz);
create table order_items(id serial primary key, order_id int references orders on delete cascade, name text, price int, qty int check(qty between 1 and 50));

create function my_role() returns text language sql stable security definer set search_path=public as $$select role from profiles where id=auth.uid()$$;
create function on_signup() returns trigger language plpgsql security definer set search_path=public as $$begin insert into profiles(id,name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',new.email));return new;end$$;
create trigger signup after insert on auth.users for each row execute function on_signup();

alter table profiles enable row level security; alter table shops enable row level security; alter table items enable row level security; alter table zones enable row level security; alter table orders enable row level security; alter table order_items enable row level security;
create policy p1 on profiles for select using(id=auth.uid() or my_role()='admin');
create policy p2 on profiles for update using(my_role()='admin');
create policy s1 on shops for select using(true);
create policy s2 on shops for all using(my_role()='admin');
create policy i1 on items for select using(true);
create policy i2 on items for all using(my_role()='admin' or exists(select 1 from shops s where s.id=shop_id and s.owner_id=auth.uid()));
create policy z1 on zones for select using(true);
create policy z2 on zones for all using(my_role()='admin');
create policy o1 on orders for select using(customer_id=auth.uid() or courier_id=auth.uid() or my_role()='admin' or exists(select 1 from shops s where s.id=shop_id and s.owner_id=auth.uid()) or (my_role()='courier' and courier_id is null and status in('accepted','cooking','ready')));
create policy oi on order_items for select using(exists(select 1 from orders o where o.id=order_id));

-- cart: [{id,qty}]; one order per shop; prices come from the DB only
create function create_order(cart jsonb,zone int,addr text,tel text,comment text,method text,la float,ln float) returns void language plpgsql security definer set search_path=public as $$
declare s int; o int; total int; z zones;
begin
 if auth.uid() is null then raise 'Войдите в аккаунт'; end if;
 if coalesce(trim(addr),'')='' or coalesce(trim(tel),'')='' then raise 'Укажите адрес и телефон'; end if;
 select * into z from zones where id=zone; if z.id is null then raise 'Выберите район'; end if;
 if coalesce(jsonb_array_length(cart),0)=0 or (select count(*) from jsonb_to_recordset(cart) c(id int,qty int) join items i on i.id=c.id and i.available join shops h on h.id=i.shop_id and h.is_open)<>jsonb_array_length(cart) then raise 'Часть товаров недоступна'; end if;
 for s in select distinct i.shop_id from jsonb_to_recordset(cart) c(id int,qty int) join items i on i.id=c.id loop
  select sum(i.price*c.qty) into total from jsonb_to_recordset(cart) c(id int,qty int) join items i on i.id=c.id where i.shop_id=s;
  insert into orders(customer_id,shop_id,address,phone,note,pay,subtotal,fee,lat,lng) values(auth.uid(),s,z.name||', '||addr,tel,comment,method,total,case when total>=z.free_from then 0 else z.fee end,la,ln) returning id into o;
  insert into order_items(order_id,name,price,qty) select o,i.name,i.price,c.qty from jsonb_to_recordset(cart) c(id int,qty int) join items i on i.id=c.id where i.shop_id=s;
 end loop;
end$$;

create function set_status(oid int,st text) returns void language plpgsql security definer set search_path=public as $$
declare o orders; r text:=my_role(); own boolean; step text; ok boolean;
begin
 select * into o from orders where id=oid for update;
 own:=exists(select 1 from shops where id=o.shop_id and owner_id=auth.uid());
 step:=o.status||'>'||st;
 ok:=(step in('new>accepted','accepted>cooking','cooking>ready') and (own or r='admin'))
  or (step in('ready>on_way','on_way>delivered') and (r='admin' or (r='courier' and o.courier_id=auth.uid())))
  or (st='cancelled' and o.status not in('delivered','cancelled') and (r='admin' or ((own or o.customer_id=auth.uid()) and o.status in('new','accepted','cooking'))));
 if not coalesce(ok,false) then raise 'Нельзя сменить статус'; end if;
 update orders set status=st, done_at=case when st='delivered' then now() end where id=oid;
end$$;

create function assign(oid int,cid uuid default null) returns void language plpgsql security definer set search_path=public as $$
declare c uuid:=coalesce(cid,auth.uid()); r text:=my_role();
begin
 if not coalesce(r='admin' or (r='courier' and c=auth.uid()),false) then raise 'Нет доступа'; end if;
 if not exists(select 1 from profiles where id=c and role='courier') then raise 'Это не курьер'; end if;
 perform pg_advisory_xact_lock(hashtext(c::text));
 if (select count(*) from orders where courier_id=c and status not in('delivered','cancelled'))>=3 then raise 'Уже 3 активных заказа'; end if;
 update orders set courier_id=c where id=oid and status not in('delivered','cancelled') and (r='admin' or (courier_id is null and status in('accepted','cooking','ready')));
 if not found then raise 'Заказ уже занят'; end if;
end$$;

create function set_location(la float,ln float) returns void language sql security definer set search_path=public as $$update orders set clat=la,clng=ln where courier_id=auth.uid() and status='on_way'$$;

insert into zones(name,fee) values('Центр',400),('Северный',500),('Южный',500),('Вокзал',600),('Пригород',800);
insert into shops(name,address) values('Кафе «Алтын»','ул. Ауэзова, 24');
insert into items(shop_id,name,price) values(1,'Лагман',1800),(1,'Манты (6 шт.)',2200),(1,'Чай чёрный',400);
