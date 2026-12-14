import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const TOKEN_IA = process.env.MI_TOKEN_IA;
const NICHO = "Smart Home Organization, Space-Saving Ideas & Practical Household Hacks";

function crearSlug(texto) {
  return texto
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') + '-' + Date.now().toString().slice(-4);
}

async function run() {
  const { data: existentes } = await supabase
    .from('articulos')
    .select('titulo')
    .order('creado_at', { ascending: false })
    .limit(25);

  const listaEvitar = (existentes || []).map(a => a.titulo).join(' | ');

  const prompt = `You are a viral lifestyle & home editor. Write 1 original, highly engaging, practical listicle article in English about: ${NICHO}.
Do NOT repeat any of these existing titles: [${listaEvitar}].
Return ONLY valid JSON with these exact keys:
{
  "titulo": "Catchy curiosity-driven title (max 70 chars)",
  "categoria": "Short category name (e.g. Kitchen, Small Spaces, Cleaning)",
  "resumen": "2-sentence compelling summary for social media and previews",
  "contenido_html": "Well-structured HTML using <h2>, <p>, and <ul><li> tags, at least 650 words, helpful tips, no <html> or <body> tags"
}`;

  const res = await fetch('https://models.github.ai/inference/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${TOKEN_IA}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'openai/gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' }
    })
  });

  const json = await res.json();
  const rawText = json.choices?.[0]?.message?.content;
  if (!rawText) throw new Error("Respuesta inesperada de la IA: " + JSON.stringify(json));

  const articulo = JSON.parse(rawText);
  const slug = crearSlug(articulo.titulo);
  const seed = encodeURIComponent(articulo.categoria.toLowerCase());
  const imagen_url = `https://picsum.photos/seed/${seed}-${Date.now()}/1200/675`;

  const { error } = await supabase.from('articulos').insert({
    slug,
    titulo: articulo.titulo,
    categoria: articulo.categoria,
    resumen: articulo.resumen,
    contenido_html: articulo.contenido_html,
    imagen_url
  });

  if (error) throw error;
  console.log("Artículo publicado con éxito:", articulo.titulo);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
