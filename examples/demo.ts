import {entry,defaults,StudyError,type Input,type Entry,type RecordData,type Profile,type Command,type Lesson,type Signal} from "../core/contracts.ts";
import {project,summary,type Subject} from "../core/learning.ts";
const key="study-desk-demo-v1";
const names=[
 ["통계의 첫걸음","숫자 뒤에 숨은 이야기를 읽고, 일상에서 데이터를 해석한다.","평균과 중앙값","범위와 산포","가중평균"],
 ["여행 영어","낯선 도시에서 필요한 것을 자신 있게 질문한다.","길 묻기","주문하기","체크인"],
 ["경제학 입문","선택과 비용이 가격에 미치는 영향을 살펴본다.","기회비용","한계비용","시장 균형"]
];
type Exercise=Lesson&{answer:string;hint:string;why:string;alt:string};
const examples:Exercise[][]=[
 [
 {body:"## 열 개의 숫자 대신 한 개의 값\n\n평균은 전체를 **똑같이 나눴을 때** 한 명이 받을 양이야. 중앙값은 작은 값부터 줄을 세웠을 때 한가운데에 서는 값이지.\n\n$$\\bar{x} = \\frac{x_1 + x_2 + \\cdots + x_n}{n}$$\n\n한 값만 크게 달라지면 평균과 중앙값은 어떻게 변할까?",
 example:"세 친구가 읽은 책이 2권, 3권, 10권이라면 평균은 **5권**, 중앙값은 **3권**이야. 마지막 친구가 100권을 읽어도 중앙값은 그대로야.",question:"2, 4, 9의 산술평균은 얼마일까? 숫자로 답해 봐.",answer:"5",hint:"세 수를 모두 더하고, 더한 수의 개수로 나눠 봐.",why:"합은 15이고 값이 3개여서 15 ÷ 3 = 5야.",alt:"4, 5, 6의 산술평균을 숫자로 써 봐.",sources:[]},
 {body:"## 같은 평균, 다른 풍경\n\n두 카페 모두 커피 한 잔을 받는 데 평균 5분이 걸려. 첫 번째 카페는 매번 5분, 두 번째 카페는 어떤 날은 1분, 다른 날은 9분이야. **시간이 늘 일정한 곳**을 고르려면 무엇을 봐야 할까?\n\n### 가장 간단한 흩어짐의 척도\n\n가장 큰 값에서 가장 작은 값을 빼면 자료의 **범위**를 구할 수 있어.\n\n$$R = x_{\\max} - x_{\\min}$$\n\n| 대기 시간 | 평균 | 범위 |\n| --- | ---: | ---: |\n| 5, 5, 5 | 5분 | 0분 |\n| 1, 5, 9 | 5분 | 8분 |",
 example:"일주일 중 사흘의 기온이 12℃, 16℃, 19℃였어. 최고와 최저의 차이인 **7℃** 가 이 자료의 범위야.",question:"2분, 4분, 8분을 기다렸어. 대기 시간의 범위는 몇 분일까? 숫자만 적어 봐.",answer:"6",hint:"가운데 값은 잠시 가려 봐. 가장 오래 기다린 시간과 가장 짧게 기다린 시간의 차이는 얼마일까?",why:"최댓값에서 최솟값을 빼면 두 끝 사이의 거리인 6분을 얻어.",alt:"5분, 9분, 11분의 범위는 몇 분일까?",sources:[]},
 {body:"## 비중을 반영하는 평균\n\n관측값마다 같은 무게를 주지 않고, 개수나 중요도에 따라 다른 무게를 주는 방법이야.\n\n$$\\bar x_w=\\frac{\\sum w_i x_i}{\\sum w_i}$$",
 example:"사과 두 개를 개당 1천 원에, 한 개를 4천 원에 샀다면 개당 평균 가격은 2천 원이야.",question:"2점 두 명과 8점 한 명의 평균 점수는? 숫자로 적어 봐.",answer:"4",hint:"사람 수만큼 점수를 반복해서 적어 봐.",why:"2점이 두 번, 8점이 한 번이므로 12를 3으로 나눠 4점이야.",alt:"8점 한 명, 2점 두 명이라면 전체 평균은 몇 점일까?",sources:[]}
 ],
 [
 ["길 묻기","Where is the station?","Where ___ the station? 빈칸에 들어갈 동사를 적어 봐.","is","the station은 단수야.","역은 단수 명사라서 is를 사용해.","Where ___ the museum?"],
 ["주문하기","I'd like a coffee, please.","I'd ___ a tea. 빈칸을 채워 봐.","like","want보다 공손한 표현을 떠올려 봐.","would like는 공손한 요청을 나타내.","I'd ___ a sandwich."],
 ["체크인","I have a reservation.","예약을 뜻하는 영어 명사 하나를 써 봐. (r로 시작)","reservation","reserve의 명사형을 생각해 봐.","예약은 reservation이야.","I have a ___. 예약이 있다는 뜻으로 채워 봐."]
 ].map(([title,example,question,answer,hint,why,alt])=>({body:"## "+title+"\n\n예문을 소리 내어 읽고, 장소와 물건을 바꿔 말해 보자.",example,question,answer,hint,why,alt,sources:[]})),
 [
 ["기회비용","일하는 대신 쉬기로 했다면 포기한 가장 가치 있는 대안의 가치가 기회비용이야.","포기한 최선의 대안의 가치는?","기회비용","네 글자야. 눈에 보이지 않는 비용도 포함해.","기회비용은 포기한 대안 중 가장 큰 가치야.","선택 때문에 포기한 차선의 가치를 뭐라고 할까?"],
 ["한계비용","빵 한 개를 추가로 만들 때 늘어나는 비용이 한계비용이야.","한 단위 추가 생산에 따른 총비용의 증가분은?","한계비용","평균이 아니라 추가로 드는 비용이야.","한계비용은 산출량을 한 단위 늘릴 때의 비용 변화야.","한 개 더 만들 때의 추가 비용은?"],
 ["시장 균형","다른 조건이 같을 때, 사고자 하는 양과 팔고자 하는 양이 같은 가격을 찾는 거야.","균형에서 공급량과 일치하는 것은?","수요량","소비자가 사려는 양이야.","균형 가격에서 공급량과 수요량이 일치해.","균형에서 생산자의 공급량과 같은 소비자의 구매 희망량은?"]
 ].map(([title,example,question,answer,hint,why,alt])=>({body:"## "+title+"\n\n일상의 선택을 경제학의 언어로 설명해 보자.",example,question,answer,hint,why,alt,sources:[]}))
];
function lesson(e:Exercise):Lesson{return {body:e.body,example:e.example,question:e.question,sources:[]}}
function grade(e:Exercise,pass:boolean):RecordData{
 return {type:"grade",result:{message:pass?"맞았어! "+e.why:"한 번 더 생각해 보자. "+e.hint,verdict:pass?"pass":"retry",mistake:pass?"":"핵심 조건을 다시 확인해야 해.",next:pass?"다음 단원으로 이동":e.hint,evidence:pass?e.why:"제출한 내용이 예시 답과 달라.",reviewAnswer:e.why}}
}
export function sample(i:number,now=Date.now()){
 const [title,goal,...titles]=names[i],ex=examples[i];
 const profile:Profile={title,goal,background:"입문",style:"간단한 예시부터"};
 const events:Entry[]=[];
 const put=(id:string,d:RecordData)=>events.push(entry(id,d,new Date(now-(i+1)*86400000+events.length*1000)));
 put(crypto.randomUUID(),{type:"create",profile});
 function turn(intent:Input["intent"],unit:number,text:string,result:RecordData){
  const id=crypto.randomUUID();
  put(id,{type:"submit",input:{intent,unit,text,quote:"",materials:[],session:defaults}});
  put(id,result)
 }
 turn("plan",0,"첫 수업을 시작하자.",{type:"plan",result:{intro:"오늘은 예시에서 시작해 한 문제를 직접 풀어 보자.",units:titles.map(t=>({title:t,objective:t+"의 핵심을 사례에 적용하기",criterion:"확인 문제에 정확하게 답한다."})),first:lesson(ex[0])}});
 for(let j=0;j<[1,2,0][i];j++){
  turn("grade",j,ex[j].answer,grade(ex[j],true));
  turn("lesson",j+1,"다음 수업을 열어 줘.",{type:"lesson",result:lesson(ex[j+1])});
 }
 return events;
}
export function demoAnswer(s:Subject,input:Input):RecordData{
 const i=names.findIndex(n=>n[0]===s.profile.title);
 const e=examples[i][input.unit];
 switch(input.intent){
  case "lesson":return {type:"lesson",result:lesson(e)};
  case "grade":return grade(e,input.text.trim().toLowerCase()===e.answer);
  case "practice":return {type:"practice",result:{sources:[],message:"조건을 바꿔 다시 연습해 보자.",question:s.units[input.unit].lesson?.question===e.alt?e.question:e.alt}};
  default:return {type:"reply",result:{message:input.intent==="solve"?e.why:input.intent==="hint"?e.hint:"**예시 튜터** · 실제 AI는 연결하지 않은 체험 수업이야.\n\n"+e.hint,sources:[]}};
 }
}
export function seed(){
 return Object.fromEntries(names.map((_,i)=>[crypto.randomUUID(),sample(i)])) as Record<string,Entry[]>;
}
export async function demoRequest(c:Command,id:string,signal?:Signal){
 const db:Record<string,Entry[]>=JSON.parse(localStorage.getItem(key)||"null")||seed();
 const save=()=>localStorage.setItem(key,JSON.stringify(db));
 if(c.op==="list"){save();return {subjects:Object.keys(db).map(id=>summary(project(id,db[id]))).sort((a,b)=>b.updated.localeCompare(a.updated)),activity:[],folder:"체험 모드 · 이 브라우저에만 저장"}}
 if(c.op==="time")return true;
 if(!("subject" in c)||!db[c.subject])throw new StudyError("체험 모드에서는 예시 과목만 사용할 수 있어.");
 const events=db[c.subject],s=project(c.subject,events);
 if(c.op==="get")return s;
 if(c.op==="export")return {format:"study-desk/1",events};
 if(s.revision!==c.revision)throw new StudyError("다른 탭에서 변경했어. 다시 시도해 줘.");
 if(c.op==="turn"){
  events.push(entry(id,{type:"submit",input:c.input}));
  const answer=demoAnswer(s,c.input);
  const text=answer.type==="reply"||answer.type==="grade"?answer.result.message:"예시 수업을 준비하고 있어.";
  signal?.(text.slice(0,6));await new Promise(r=>setTimeout(r,280));signal?.(text);
  events.push(entry(id,answer));
 }else{
  const {op,subject,revision,...fields}=c;
  events.push(entry(id,{type:op,...fields} as RecordData))
 }
 const result=project(c.subject,events);save();return result;
}
