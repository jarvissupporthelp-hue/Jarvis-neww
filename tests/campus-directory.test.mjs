import assert from 'node:assert/strict';import test from 'node:test';
import {filterCampusResources,campusMinute,parseCampusClock,filterCampusMeetings} from '../modules/campus/directory.ts';
const room={id:'r1',title:'Salle Réseau',kind:'room',building:'IMA',floor:2,capacity:10,accessible:true,features:['Projector'],opens:480,closes:1200,position:1};
const rows=[room,{...room,id:'r2',title:'Quiet room',building:'Main',capacity:5,accessible:false},{...room,id:'bk',title:'Book',kind:'book'}];
test('campus directory combines live search, type, building, floor, capacity and accessibility',()=>{
 assert.deepEqual(filterCampusResources(rows,'reseau projector','room','IMA','2','10',true).map(r=>r.id),['r1']);
 assert.deepEqual(filterCampusResources(rows,'','room','','','6').map(r=>r.id),['r1']);
 assert.deepEqual(filterCampusResources(rows,'','room','Main','','',true),[]);assert.equal(campusMinute(1440),'24:00');assert.equal(campusMinute(480),'08:00');
});
test('meeting directory uses actual dates and statuses, including cancelled future meetings in history',()=>{
 const m={id:'a',topic:'Réseaux',agenda:'Test',studentId:'s',lecturerId:'l',startAt:'2026-12-25T12:00:00+04:00',status:'pending',durationMinutes:80,response:'',participants:[]};
 const meetings=[m,{...m,id:'b',status:'cancelled'},{...m,id:'c',startAt:'2026-12-24T12:00:00+04:00'}],people=[{id:'l',name:'Fixture Lecturer',role:'lecturer'}],now=Date.parse('2026-12-25T11:00:00+04:00');
 assert.deepEqual(filterCampusMeetings(meetings,people,'reseaux fixture','',now).upcoming.map(m=>m.id),['a']);assert.deepEqual(filterCampusMeetings(meetings,people,'','',now).history.map(m=>m.id),['b','c']);assert.deepEqual(filterCampusMeetings(meetings,people,'','cancelled',now).history.map(m=>m.id),['b']);
});

test("staff opening hours use valid readable times without changing minute-based API values",()=>{assert.equal(parseCampusClock("08:30"),510);assert.equal(parseCampusClock("24:00",true),1440);assert.equal(parseCampusClock("24:00"),null);for(const value of ["8:30","12:60","25:00","480",null])assert.equal(parseCampusClock(value),null);});
