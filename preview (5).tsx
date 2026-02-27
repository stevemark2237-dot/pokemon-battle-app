import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";

// Type colors
const typeColors: Record<string, string> = {
  fire: "#FF4500", water: "#1E90FF", grass: "#32CD32", electric: "#FFD700",
  ice: "#00FFFF", fighting: "#8B0000", poison: "#800080", ground: "#DEB887",
  flying: "#87CEEB", psychic: "#FF69B4", bug: "#9ACD32", rock: "#A9A9A9",
  ghost: "#4B0082", dragon: "#483D8B", dark: "#2F4F4F", steel: "#B0C4DE",
  normal: "#D3D3D3"
};

// Forbidden moves per type
const forbiddenMoveTypes: Record<string,string[]> = {
  normal: ["ghost"], ghost: ["normal","fighting"], fighting: ["ghost"],
  poison: ["steel"], ground: ["electric"], electric: ["ground"],
  psychic: ["dark"], dark: ["psychic"], dragon: ["fairy"], fairy: ["dragon"]
};

// Cache Pokémon type data
const typeCache: Record<string, any> = {};
const API = "https://pokeapi.co/api/v2";

// Fetch Pokémon type data
async function fetchTypeData(typeName: string) {
  if (typeCache[typeName]) return typeCache[typeName];
  const res = await fetch(`${API}/type/${typeName}`);
  const data = await res.json();
  typeCache[typeName] = data;
  return data;
}

// Fetch Pokémon info
async function fetchPokemon(name: string, hp: number) {
  const res = await fetch(`${API}/pokemon/${name.toLowerCase()}`);
  if (!res.ok) throw new Error("Pokemon not found");
  const data = await res.json();
  const types = data.types.map(t=>t.type.name);
  const stats = {
    atk: data.stats.find(s=>s.stat.name==="attack")?.base_stat||50,
    def: data.stats.find(s=>s.stat.name==="defense")?.base_stat||50,
    spa: data.stats.find(s=>s.stat.name==="special-attack")?.base_stat||50,
    spd: data.stats.find(s=>s.stat.name==="special-defense")?.base_stat||50,
    spe: data.stats.find(s=>s.stat.name==="speed")?.base_stat||50
  };
  const sprite = data.sprites.front_default;
  const moves = await fetchRandomMoves(data.moves, types);
  return { name: data.name, types, hp, maxHP: hp, stats, sprite, moves, fainted: false, multiTurnStatus:{} };
}

// Check if a Pokémon can learn a move type
function isMoveAllowed(pokemonTypes, moveType){
  for (const pType of pokemonTypes){
    const forbidden = forbiddenMoveTypes[pType];
    if(!forbidden || !forbidden.includes(moveType)) return true;
  }
  return false;
}

// Determine PP based on move power (rough Emerald approximation)
function determinePP(power){
  if(!power) return 35;
  if(power>=120) return 5;
  if(power>=100) return 10;
  if(power>=80) return 15;
  if(power>=60) return 20;
  return 35;
}

// Fetch 4 moves for Pokémon matching type rules
async function fetchRandomMoves(moveList, types){
  const shuffled = [...moveList].sort(()=>Math.random()-0.5);
  const result = [];
  for(let m of shuffled){
    if(result.length>=4) break;
    try{
      const res = await fetch(m.move.url);
      const data = await res.json();
      const type = data.type.name;
      if(!isMoveAllowed(types,type)) continue;
      if(data.damage_class.name==="status") continue; // skip non-damage moves
      if(types.includes(type) || Math.random()<0.25){
        const pp = determinePP(data.power);
        result.push({
          name: data.name,
          type,
          power: data.power || 40,
          accuracy: data.accuracy || 100,
          priority: data.priority,
          category: data.damage_class.name,
          pp,
          maxPP: pp,
          multiTurn: data.name.toLowerCase()==="bide"?{turns:2,stored:0}:null
        });
      }
    }catch{}
  }
  return result;
}

// Damage calculation
async function calcDamage(attacker, defender, move){
  // Multi-turn move
  if(move.multiTurn){
    if(move.multiTurn.stored < move.multiTurn.turns-1){
      move.multiTurn.stored++;
      return {damage:0, waiting:true, effect:`${attacker.name} is waiting...`};
    }
    move.multiTurn.stored=0;
  }

  // Miss check
  if(move.accuracy<100 && Math.random()*100>move.accuracy) return {damage:0, missed:true};

  // Immunity checks
  if(move.type==="normal" && defender.types.includes("ghost")) return {damage:0, immune:true};
  if(move.type==="fighting" && defender.types.includes("ghost")) return {damage:0, immune:true};
  if(move.type==="psychic" && defender.types.includes("dark")) return {damage:0, immune:true};
  if(move.type==="dark" && defender.types.includes("psychic")) return {damage:0, immune:true};

  const isCrit = Math.random()<0.0625;
  let damage = move.power;
  if(attacker.types.includes(move.type)) damage*=1.5;

  const typeData = await fetchTypeData(move.type);
  let mult=1;
  defender.types.forEach(t=>{
    if(typeData.damage_relations.double_damage_to.some(x=>x.name===t)) mult*=2;
    if(typeData.damage_relations.half_damage_to.some(x=>x.name===t)) mult*=0.5;
    if(typeData.damage_relations.no_damage_to.some(x=>x.name===t)) mult*=0;
  });
  damage=Math.floor(damage*mult);
  if(isCrit) damage=Math.floor(damage*1.5);

  let effectText="";
  if(isCrit) effectText+=" Critical hit!";
  if(mult>1) effectText+=" Super effective!";
  else if(mult<1 && mult>0) effectText+=" Not very effective!";
  else if(mult===0) effectText+=" No effect!";

  return {damage, missed:false, immune:false, crit:isCrit, effectText};
}

// Emerald-style animated text
function AnimatedText({text}) {
  const [displayed,setDisplayed] = useState("");
  useEffect(()=>{
    setDisplayed("");
    let i=0;
    const interval = setInterval(()=>{
      setDisplayed(text.slice(0,i+1));
      i++;
      if(i>=text.length) clearInterval(interval);
    },25);
    return ()=>clearInterval(interval);
  },[text]);
  return <div className="gba-text-box font-pixel text-xl text-white bg-gray-800 border-4 border-green-500 rounded-xl p-3 h-20 overflow-hidden">{displayed}</div>;
}

// Main component
export default function BattleWebsite(){
  const [phase,setPhase]=useState("setup");
  const [input1,setInput1]=useState("");
  const [input2,setInput2]=useState("");
  const [team1,setTeam1]=useState([]);
  const [team2,setTeam2]=useState([]);
  const [active1,setActive1]=useState(0);
  const [active2,setActive2]=useState(0);
  const [log,setLog]=useState("");
  const [turn,setTurn]=useState(1);
  const [waitingForSwitch,setWaitingForSwitch]=useState(false);
  const [damageFloats,setDamageFloats]=useState([]);
  const [shakeIds,setShakeIds]=useState({});
  const [winner,setWinner]=useState(null);

  async function buildTeam(input,setTeam){
    const entries = input.split(/\n|,/);
    const team=[];
    for(let e of entries){
      const [name,hp] = e.trim().split(" ");
      if(!name||!hp) continue;
      if(team.length>=6) break;
      const p = await fetchPokemon(name,Number(hp));
      team.push(p);
    }
    setTeam(team);
  }

  async function startBattle(){
    await buildTeam(input1,setTeam1);
    await buildTeam(input2,setTeam2);
    setLog("Battle started!");
    setTurn(1);
    setPhase("battle");
  }

  async function useMove(player,index){
    if(waitingForSwitch){setLog("Please switch a Pokémon first!"); return;}
    if(player!==turn){setLog(`Player ${turn}'s turn`); return;}
    const attacker = player===1?team1[active1]:team2[active2];
    const defender = player===1?team2[active2]:team1[active1];
    const move = attacker.moves[index];
    if(move.pp<=0){setLog(`${move.name.toUpperCase()} has no PP left!`); return;}
    move.pp--;

    const result = await calcDamage(attacker,defender,move);

    if(result.missed) setLog(`${attacker.name.toUpperCase()} missed ${move.name.toUpperCase()}!`);
    else if(result.immune) setLog(`No effect! ${defender.name.toUpperCase()} immune to ${move.type.toUpperCase()}!`);
    else {
      const floatID=Math.random();
      setDamageFloats(f=>[...f,{id:floatID,target:player===1?active2:active1,text:`-${result.damage}`}]);
      setShakeIds(s=>({...s,[player===1?active2:active1]:true}));
      setTimeout(()=>{setDamageFloats(f=>f.filter(f2=>f2.id!==floatID)); setShakeIds(s=>({...s,[player===1?active2:active1]:false}));},1500);

      defender.hp=Math.max(0,defender.hp-result.damage);
      if(defender.hp===0 && !defender.fainted){
        defender.fainted=true;
        setWaitingForSwitch(true);
        setLog(`${defender.name.toUpperCase()} FAINTED! Choose a new Pokémon.`);
      } else setLog(`${attacker.name.toUpperCase()} used ${move.name.toUpperCase()}! Damage: ${result.damage}${result.effectText}`);

      const all1Dead=team1.every(p=>p.fainted), all2Dead=team2.every(p=>p.fainted);
      if(all1Dead){setWinner(2); setLog("PLAYER 2 WINS!");}
      if(all2Dead){setWinner(1); setLog("PLAYER 1 WINS!");}
    }
    setTeam1([...team1]); setTeam2([...team2]);
    if(!waitingForSwitch && !winner) setTurn(turn===1?2:1);
  }

  function switchPokemon(player,index){
    const team = player===1?team1:team2;
    if(team[index].fainted){setLog("Cannot switch to fainted Pokémon!"); return;}
    if(player===1) setActive1(index);
    else setActive2(index);
    setLog(`${team[index].name.toUpperCase()} is now active!`);
    setWaitingForSwitch(false);
    if(!winner)setTurn(player===1?2:1);
  }

  function restartBattle(){setPhase("setup"); setTeam1([]); setTeam2([]); setWinner(null); setActive1(0); setActive2(0); setLog(""); setTurn(1);}

  if(phase==="setup") return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 to-black text-white p-6 space-y-4">
      <h1 className="text-3xl font-bold text-center text-green-400">Pokémon Battle Setup (6 each)</h1>
      <textarea className="bg-gray-800 border border-gray-600 p-3 w-full rounded h-40" placeholder="Player 1 team..." value={input1} onChange={e=>setInput1(e.target.value)}/>
      <textarea className="bg-gray-800 border border-gray-600 p-3 w-full rounded h-40" placeholder="Player 2 team..." value={input2} onChange={e=>setInput2(e.target.value)}/>
      <button onClick={startBattle} className="w-full bg-green-600 hover:bg-green-500 p-3 rounded">Start Battle</button>
    </div>
  );

  const p1=team1[active1], p2=team2[active2];
  if(!p1||!p2) return <div>Loading...</div>;
  const renderFainted=(fainted)=>fainted?<div className="absolute inset-0 flex items-center justify-center text-red-600 text-6xl font-bold">✖</div>:null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-900 to-black text-white p-6 grid grid-cols-2 gap-4 relative">
      {winner && <div className="fixed top-1/3 left-1/2 -translate-x-1/2 bg-green-600 px-10 py-6 rounded-xl text-4xl font-bold z-50 text-white">
        PLAYER {winner} WINS! <button className="ml-4 bg-white text-green-600 px-3 py-1 rounded" onClick={restartBattle}>Play Again</button>
      </div>}

      <PlayerPanel team={team1} active={active1} useMove={useMove} switchPokemon={switchPokemon} shakeIds={shakeIds} damageFloats={damageFloats} renderFainted={renderFainted} isPlayer1={true} turn={turn}/>
      <PlayerPanel team={team2} active={active2} useMove={useMove} switchPokemon={switchPokemon} shakeIds={shakeIds} damageFloats={damageFloats} renderFainted={renderFainted} isPlayer1={false} turn={turn}/>

      <AnimatedText text={log}/>

      <style>{`
        @keyframes shake {0%{transform:translateX(0);}25%{transform:translateX(-5px);}50%{transform:translateX(5px);}75%{transform:translateX(-5px);}100%{transform:translateX(0);}}
        .animate-shake{animation:shake 0.3s;}
        .gba-text-box{font-family:'PressStart2P',monospace;letter-spacing:1px;}
      `}</style>
    </div>
  );
}

// Player Panel Component
function PlayerPanel({team,active,useMove,switchPokemon,shakeIds,damageFloats,renderFainted,isPlayer1,turn}){
  const p = team[active];
  return (
    <div className="relative">
      <motion.img src={p.sprite} className={`w-32 ${shakeIds[active]?"animate-shake":""}`} animate={{x:[0,10,0]}} transition={{duration:0.3}}/>
      {renderFainted(p.fainted)}
      {damageFloats.filter(f=>f.target===active).map(f=>(
        <motion.div key={f.id} initial={{y:0,opacity:1}} animate={{y:-50,opacity:0}} transition={{duration:1}} className="absolute text-red-500 font-bold text-2xl">{f.text}</motion.div>
      ))}

      <h2 className="text-2xl font-bold text-yellow-400">{p.name.toUpperCase()} ({p.types.join(", ").toUpperCase()})</h2>
      <div className="w-32 h-4 rounded mt-1 relative overflow-hidden bg-gray-600">
        <motion.div animate={{width:`${(p.hp/p.maxHP)*100}%`, backgroundColor:`rgb(${255*(1-p.hp/p.maxHP)},${255*(p.hp/p.maxHP)},0)`}} className="h-4 rounded"></motion.div>
      </div>
      <div className="text-sm text-white mt-1">{Math.ceil(p.hp)}/{p.maxHP} HP</div>

      {/* Moves */}
      <div className="flex flex-wrap mt-2">{p.moves.map((m,i)=>(
        <div key={i} className="m-1 flex flex-col">
          <button onClick={()=>useMove(isPlayer1?1:2,i)} style={{backgroundColor:typeColors[m.type], color:m.type==='normal'?'black':'white', padding:"0.5rem", fontWeight:"bold", fontSize:"14px", borderRadius:"5px"}}>
            {m.name} ({m.power}) PP:{m.pp}/{m.maxPP}
          </button>
          <span className="text-sm text-gray-200">{m.type.toUpperCase()}</span>
        </div>
      ))}</div>

      {/* Bench */}
      <div className="mt-4 flex flex-wrap gap-2">
        {team.map((_,i)=>(
          <div key={i} onClick={()=>switchPokemon(isPlayer1?1:2,i)} className="relative flex flex-col items-center cursor-pointer px-1 py-1" style={{opacity:team[i].fainted?0.4:1, backgroundColor:typeColors[team[i].types[0]], width:'6rem', borderRadius:'0.5rem', marginBottom:'0.5rem'}}>
            <img src={team[i].sprite} className="w-12 h-12"/>
            {renderFainted(team[i].fainted)}
            <span className="font-bold text-white truncate w-full text-center">{team[i].name.toUpperCase()}</span>
            <div className="text-xs text-white">{Math.ceil(team[i].hp)}/{team[i].maxHP}</div>
          </div>
        ))}
      </div>
    </div>
  );
}