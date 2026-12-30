(function(){
  const config=window.LOSTFIND_SUPABASE||{};
  const configured=()=>/^https:\/\/.+/.test(config.url||"")&&(config.anonKey||"").length>20;
  const base=()=>String(config.url||"").replace(/\/$/,"");
  const authHeaders=()=>{const token=localStorage.getItem("lostfind-access-token");return token?{Authorization:`Bearer ${token}`}:{}};
  async function request(path,options={}){
    if(!configured())throw new Error("Supabase is not configured");
    const response=await fetch(`${base()}/rest/v1/${path}`,{...options,headers:{apikey:config.anonKey,Authorization:`Bearer ${config.anonKey}`,...authHeaders(),"Content-Type":"application/json",Prefer:"return=representation",...(options.headers||{})}});
    const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.message||data?.hint||"Supabase request failed");return data;
  }
  async function loadItems(){
    const rows=await request("items?select=id,title,category,public_description,approximate_location,date_found,status,color,public_image_url,created_at&order=created_at.desc");
    return rows.map(row=>({id:row.id,title:row.title,category:row.category,location:row.approximate_location,date:row.date_found,description:row.public_description,color:row.color||"#dceee8",status:row.status||"open",image:row.public_image_url||null,backend:true}));
  }
  async function createItem(item){
    if(!configured())return null;
    const session=JSON.parse(localStorage.getItem("lostfind-session")||"null");if(!session?.user?.id)throw new Error("Sign in is required to publish a report.");
    const rows=await request("items",{method:"POST",body:JSON.stringify({finder_id:session.user.id,title:item.title,category:item.category,public_description:item.description,approximate_location:item.location,date_found:item.date,color:item.color,status:"open"})});
    const created=rows[0];
    let privateImagePath=null;
    if(item.image?.startsWith("data:")){privateImagePath=await uploadDataUrl("item-images",`${session.user.id}/${created.id}.jpg`,item.image);}
    await request("item_private_details",{method:"POST",body:JSON.stringify({item_id:created.id,finder_id:session.user.id,private_details:item.privateDetails,questions:item.questions,exact_loss_location:item.location_answer||item.location,lost_time_answer:item.lost_time_answer,private_image_path:privateImagePath})});
    return created;
  }
  async function uploadDataUrl(bucket,path,dataUrl){const parts=dataUrl.split(",");const mime=(parts[0].match(/:(.*?);/)||[])[1]||"application/octet-stream";const bytes=Uint8Array.from(atob(parts[1]),char=>char.charCodeAt(0));const response=await fetch(`${base()}/storage/v1/object/${bucket}/${path}`,{method:"POST",headers:{apikey:config.anonKey,...authHeaders(),Authorization:authHeaders().Authorization||`Bearer ${config.anonKey}`,"Content-Type":mime,"x-upsert":"false"},body:bytes});if(!response.ok)throw new Error("Could not upload private image");return path}
  async function updateItemStatus(id,status){return request(`items?id=eq.${encodeURIComponent(id)}`,{method:"PATCH",body:JSON.stringify({status})})}
  async function sendOtp(method,value){if(!configured())throw new Error("Could not send OTP.");const clean=method==="phone"?value.replace(/\s/g,""):value;const response=await fetch(`${base()}/auth/v1/otp`,{method:"POST",headers:{apikey:config.anonKey,"Content-Type":"application/json"},body:JSON.stringify(method==="email"?{email:clean,create_user:true}:{phone:clean,create_user:true,channel:"sms"})});if(!response.ok)throw new Error("Could not send OTP.")}
  async function verifyOtp(method,value,token){const clean=method==="phone"?value.replace(/\s/g,""):value;const response=await fetch(`${base()}/auth/v1/verify`,{method:"POST",headers:{apikey:config.anonKey,"Content-Type":"application/json"},body:JSON.stringify(method==="email"?{email:clean,token,type:"email"}:{phone:clean,token,type:"sms"})});const data=await response.json();if(!response.ok)throw new Error(data.msg||"Invalid OTP");localStorage.setItem("lostfind-access-token",data.access_token);localStorage.setItem("lostfind-session",JSON.stringify(data));return data}
  function session(){try{return JSON.parse(localStorage.getItem("lostfind-session")||"null")}catch{return null}}
  function signOut(){localStorage.removeItem("lostfind-access-token");localStorage.removeItem("lostfind-session")}
  async function createClaim(itemId,answers,proofNote){
    const session=JSON.parse(localStorage.getItem("lostfind-session")||"null");if(!session?.user?.id)throw new Error("Sign in is required to submit a claim.");
    return request("claims",{method:"POST",body:JSON.stringify({item_id:itemId,claimant_id:session.user.id,submitted_answers:answers,proof_note:proofNote||null,status:"pending"})});
  }
  async function verifyClaim(itemId,answers,proofNote){
    if(!configured())throw new Error("Supabase is not configured");
    const response=await fetch(`${base()}/functions/v1/verify-claim`,{method:"POST",headers:{apikey:config.anonKey,...authHeaders(),Authorization:authHeaders().Authorization||`Bearer ${config.anonKey}`,"Content-Type":"application/json"},body:JSON.stringify({item_id:itemId,answers,proof_note:proofNote||null})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Verification failed");return data;
  }
  window.LostFindBackend={configured,loadItems,createItem,createClaim,verifyClaim,updateItemStatus,sendOtp,verifyOtp,session,signOut};
})();
