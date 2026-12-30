import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function normalize(value: unknown) {
  return String(value ?? "").toLowerCase().trim().replace(/[^a-z0-9]/g, "");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader) return json({ error: "Authentication required" }, 401);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Authentication required" }, 401);
    const { item_id, answers, proof_note } = await request.json();
    if (!item_id || !Array.isArray(answers)) return json({ error: "item_id and answers are required" }, 400);
    const { data: details, error: detailsError } = await admin.from("item_private_details").select("questions,private_details,exact_loss_location,lost_time_answer,private_image_path").eq("item_id", item_id).single();
    if (detailsError || !details) return json({ error: "Private verification details unavailable" }, 404);
    const expected = Array.isArray(details.questions) ? details.questions : [];
    const answersMatch = expected.length === answers.length && expected.every((question: any, index: number) => normalize(question.answer) === normalize(answers[index]));
    if (!answersMatch) return json({ verified: false, error: "The verification answers do not match" }, 403);
    const { data: claim, error: claimError } = await admin.from("claims").insert({ item_id, claimant_id: user.id, submitted_answers: answers, proof_note: proof_note || null, status: "pending" }).select("id,status").single();
    if (claimError) return json({ error: claimError.message }, 400);
    let image_url = null;
    if (details.private_image_path) {
      const signed = await admin.storage.from("item-images").createSignedUrl(details.private_image_path, 600);
      image_url = signed.data?.signedUrl || null;
    }
    return json({ verified: true, claim_id: claim.id, status: claim.status, private_details: details.private_details, exact_loss_location: details.exact_loss_location, lost_time_answer: details.lost_time_answer, image_url });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
