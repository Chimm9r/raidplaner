import { DurableObject } from "cloudflare:workers";

const origin="https://raidplaner.chimme.de";
const headers={
  "Access-Control-Allow-Origin":origin,
  "Access-Control-Allow-Methods":"GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers":"Authorization, Content-Type, X-Revision",
  "Access-Control-Expose-Headers":"X-Revision",
  "Access-Control-Max-Age":"7200",
  "Cache-Control":"no-store",
  "Content-Type":"application/octet-stream",
  "X-Content-Type-Options":"nosniff"
};
const reply=(status,revision=0,data=null)=>new Response(data,{status,headers:{...headers,"X-Revision":String(revision)}});

export class GuildPlan extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS plan(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, data BLOB NOT NULL)");
  }
  // Synchronous SQL keeps comparing and updating the revision atomic.
  read(revision){
    const rev=this.sql.exec("SELECT rev FROM plan WHERE id=1").toArray()[0]?.rev||0;
    if(!rev||revision===rev)return {rev};
    return this.sql.exec("SELECT rev,data FROM plan WHERE id=1").one();
  }
  write(revision,data){
    const result=revision===0?this.sql.exec("INSERT OR IGNORE INTO plan VALUES(1,1,?) RETURNING rev",data):
      this.sql.exec("UPDATE plan SET rev=rev+1,data=? WHERE id=1 AND rev=? RETURNING rev",data,revision);
    return result.toArray().length===1;
  }
}

export default {
  async fetch(request,env){
    if(new URL(request.url).pathname!=="/plan")return reply(404);
    if(request.headers.get("Origin")!==origin)return reply(403);
    if(request.method==="OPTIONS")return reply(204);
    const encode=s=>new TextEncoder().encode(s);
    const actual=encode(request.headers.get("Authorization")||"");
    const expected=encode("Bearer "+env.ACCESS);
    if(!env.ACCESS||actual.length!==expected.length||!crypto.subtle.timingSafeEqual(actual,expected))return reply(401);
    const revision=Number(request.headers.get("X-Revision")??-1);
    if(!Number.isSafeInteger(revision))return reply(400);
    const obj=env.GUILD.getByName("for-the-horde");
    if(request.method==="GET"){
      const {rev,data}=await obj.read(revision);
      return reply(data?200:204,rev,data);
    }
    if(request.method!=="PUT")return reply(405);
    if(revision<0)return reply(400);
    const length=Number(request.headers.get("Content-Length"));
    if(length<29||length>1000000)return reply(413);
    const data=await request.arrayBuffer();
    if(data.byteLength!==length)return reply(400);
    return await obj.write(revision,data)?reply(200,revision+1):reply(409);
  }
};
