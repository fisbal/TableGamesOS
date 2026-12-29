import { chromium } from 'playwright';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:1260,height:620}});await p.goto('file:///tmp/icons.html');await p.screenshot({path:'/tmp/icons.png'});await b.close();
