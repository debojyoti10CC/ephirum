import { Contract, JsonRpcProvider } from "ethers";
import type { BaseContract } from "ethers";
import arenaAbi from "./abi/EphirumArena.json" with { type: "json" };
import type { PublicConfig } from "./config";
import { checkDeploymentPresence } from "./config.ts";

export const PHASE_NAMES = ["Lobby","Cancelled","Planning","Preparing views","Resolving moves","Resolving damage","Awaiting outcome","Finished","Draw"] as const;
export interface PublicArena {
  readonly block: number; readonly phase: number; readonly round: bigint;
  readonly lobbyDeadline: bigint; readonly planningDeadline: bigint; readonly result: number;
  readonly prizeClaimed: boolean;
  readonly players: readonly Readonly<{seat:number;address:string;funded:boolean;confirmed:boolean;refunded:boolean;submitted:boolean}>[];
}

/** All reads use one block; this contains public metadata only, never view/world handles. */
export async function readPublicArena(arena: BaseContract, id: bigint): Promise<PublicArena> {
  if(id<1n || id >= (1n<<256n)) throw new Error("Invalid arena ID");
  if(!arena.runner?.provider) throw new Error("Trusted provider required");
  const block=await arena.runner.provider.getBlockNumber();
  const overrides={blockTag:block};
  const state=await arena.getFunction("getArena").staticCall(id,overrides);
  const planning=await arena.getFunction("getPlanningState").staticCall(id,overrides);
  const result=await arena.getFunction("getResult").staticCall(id,overrides);
  if(typeof state.phase!=="bigint" || state.phase<0n || state.phase>8n || typeof state.seats!=="bigint" || state.seats<0n || state.seats>6n ||
    typeof planning.round!=="bigint" || planning.round<0n || typeof state.deadline!=="bigint" || state.deadline<0n ||
    typeof planning.deadline!=="bigint" || planning.deadline<0n || typeof result.outcome!=="bigint" || result.outcome<0n || result.outcome>7n || typeof result.prizeClaimed!=="boolean") throw new Error("Malformed public arena metadata");
  for(const array of [state.players,state.funded,state.confirmed,state.refunded,planning.submitted]) {
    if(!array || array.length!==6) throw new Error("Invalid public seat shape");
  }
  const players=[];
  for(let seat=0;seat<Number(state.seats);seat++) {
    const address=state.players[seat];
    const flags=[state.funded[seat],state.confirmed[seat],state.refunded[seat],planning.submitted[seat]];
    if(typeof address!=="string" || !/^0x[0-9a-fA-F]{40}$/.test(address) || /^0x0{40}$/i.test(address) || flags.some(flag=>typeof flag!=="boolean")) throw new Error("Invalid public player metadata");
    players.push(Object.freeze({seat,address:address.toLowerCase(),funded:flags[0],confirmed:flags[1],refunded:flags[2],submitted:flags[3]}));
  }
  if(new Set(players.map(player=>player.address)).size!==players.length) throw new Error("Duplicate public player");
  return Object.freeze({block,phase:Number(state.phase),round:planning.round,lobbyDeadline:state.deadline,planningDeadline:planning.deadline,
    result:Number(result.outcome),prizeClaimed:result.prizeClaimed,players:Object.freeze(players)});
}

export async function loadPublicArena(config: Readonly<PublicConfig>, id: bigint): Promise<PublicArena> {
  const provider=new JsonRpcProvider(config.rpcUrl);
  try {
    await checkDeploymentPresence(config,{request:({method,params})=>provider.send(method,params??[])});
    return await readPublicArena(new Contract(config.arenaAddress,arenaAbi,provider),id);
  } finally {provider.destroy();}
}
