export function parseArenaId(value: string): bigint {
  if (!/^[1-9][0-9]{0,77}$/.test(value)) throw new Error("Invalid arena ID");
  const id=BigInt(value);
  if(id >= (1n<<256n)) throw new Error("Arena ID exceeds uint256");
  return id;
}

/** Invite data can choose an arena ID only, never deployment identity or credentials. */
export function arenaIdFromInvite(hash: string): bigint | null {
  if(!hash || hash==="#")return null;
  if(hash.length>100 || !hash.startsWith("#"))throw new Error("Invalid invite");
  const params=new URLSearchParams(hash.slice(1));
  if(params.getAll("arena").length!==1 || [...params.keys()].some(key=>key!=="arena"))throw new Error("Invite must contain only one arena ID");
  return parseArenaId(params.get("arena")!);
}

export function createArenaInvite(currentPage: string, arenaId: string): string {
  const id=parseArenaId(arenaId);
  const url=new URL(currentPage);
  if(url.username || url.password || (url.protocol!=="https:" && !(url.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname))))throw new Error("Invite requires a public HTTPS page or local development origin");
  url.search="";url.hash=`arena=${id}`;
  return url.href;
}
