insert into stores values ('BOM','IN-MH','Asia/Kolkata'), ('BLR','IN-KA','Asia/Kolkata');
insert into products values ('MANGO','FRUIT'),('MINI','FRUIT'),('SOAP','CARE'),('WASH','CARE'),('BALM','CARE'),('SAMPLE','CARE'),('BAG','EXTRA');
insert into price_books select id,'v1','2000-01-01T00:00:00Z' from stores;
insert into price_books select id,'v2','2027-01-05T00:00:00Z' from stores;
insert into product_prices
select store,book,sku,case when sku='MANGO' and book='v2' then 17000 else paise end
from price_books cross join (values ('MANGO',15000),('MINI',4900),('SOAP',6900),('WASH',19900),('BALM',9900),('SAMPLE',0),('BAG',100)) catalog(sku,paise);
