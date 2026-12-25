import assert from "node:assert/strict";
import test from "node:test";
import {readCatalog,catalogAcknowledged,catalogChangeVisible} from "../modules/campus/catalog-payloads.ts";
const id="40000000-0000-4000-8000-000000000001",student="40000000-0000-4000-8000-000000000002";
const book={id,title:"Networks",author:"Fixture",source:"https://example.org/networks",language:"en",category:"computing",faculties:["informatics"]};
const payload={title:book.title,author:book.author,source:book.source,language:book.language,category:book.category,faculty:"informatics"};
const before={books:[],hidden:[],state:"none",manager:false,archive:null,requests:null};
const manager={books:[],hidden:[],state:null,manager:true,archive:[],requests:[{id:student,name:"Student",email:"test@example.invalid",state:"pending",reason:"Course books"}]};
test("catalog validates nested book, hidden and permission rows without exposing guest editor controls",()=>{
 assert.ok(readCatalog({books:[book],hidden:[]},false));assert.ok(readCatalog(before,true));assert.ok(readCatalog(manager,true));
 for(const bad of [null,{books:[null],hidden:[]},{books:[{...book,source:"javascript:alert(1)"}],hidden:[]},{books:[{...book,faculties:null}],hidden:[]},{books:[book,book],hidden:[]},{...manager,requests:[null]},{...manager,archive:[null]},{...before,state:"bad"},{...before,requests:manager.requests}])assert.equal(readCatalog(bad,true),null);
 assert.equal(readCatalog(manager,false),null);
 for(const ack of [null,{},true,{ok:"true"},{ok:false}])assert.equal(catalogAcknowledged(ack),false);
 assert.equal(catalogAcknowledged({ok:true}),true);
});
test("catalog verifies the intended saved record, role state, removal and restoration",()=>{
 const b=readCatalog(before,true),m=readCatalog(manager,true);
 assert.equal(catalogChangeVisible(b,b,"request",{reason:"Course books"}),false);
 assert.equal(catalogChangeVisible(b,{...b,state:"pending"},"request",{}),true);
 assert.equal(catalogChangeVisible(m,{...m,requests:[{...m.requests[0],state:"approved"}]},"approve",{id:student}),true);
 assert.equal(catalogChangeVisible(m,m,"approve",{id:student}),false);
 assert.equal(catalogChangeVisible(m,{...m,requests:[]},"deny",{id:student}),true);
 assert.equal(catalogChangeVisible(b,{...b,books:[book]},"add",payload),true);
 assert.equal(catalogChangeVisible({...b,books:[book]},{...b,books:[book]},"add",payload),false);
 assert.equal(catalogChangeVisible(b,{...b,hidden:["1342"]},"remove",{id:"1342"}),true);
 assert.equal(catalogChangeVisible(b,b,"remove",{id:"1342"}),false);
 assert.equal(catalogChangeVisible({...m,archive:[{id,title:book.title}]},{...m,books:[book]},"restore",{id}),true);
});
