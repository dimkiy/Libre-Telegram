// {"api":1,"name":"Северное сияние","draft":true,"options":[]}
// libre {"theme":{"accent":"#907AFF","round":0.28},"motion":{"press":0.93,"travel":1.3},"widget":"Мой день","menu":"Мой день","profile":"#36BCAF","player":{"accent":"#67D5CF","cover":0.85},"feed":"base media fresh * 2 * +"}
function run({event,action,input,state}) {
  if(event==="draft") return {text:input.trim().replace(/ {2,}/g," ")};
  const lines=["Время для музыки","Сделай паузу","Включи любимый трек"];
  const index=((state.index||0)+(event==="action"?1:0))%lines.length;
  return {text:lines[index],buttons:["Сменить подпись виджета"],state:{index,widget:lines[index]}};
}