import { parseInstagramUsername as p, toExcelTsv, secureRandomIndex } from "../lib/utils.ts";
const cases: [string, string|null][] = [["@Aziz_01","aziz_01"],["https://instagram.com/aziz.k?igsh=1","aziz.k"],["instagram.com/stories/vali/123","vali"],["https://www.instagram.com/p/ABC/",null],[".bad",null],["a..b",null],["ok.",null],["Ali Vali",null],["x".repeat(31),null]];
for (const [i,o] of cases) if (p(i)!==o) throw new Error(`${i} -> ${p(i)}`);
const b = toExcelTsv([["Ism","O'zbek ✓"],[1,"Ali"]]);
console.log(new TextDecoder("utf-16le").decode(b.slice(2)));
const c=[0,0,0]; for(let i=0;i<30000;i++) c[secureRandomIndex(3)]++; console.log("dist",c);
console.log("unit ok");
