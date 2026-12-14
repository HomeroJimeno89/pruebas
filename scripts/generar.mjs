const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TOKEN_IA = process.env.MI_TOKEN_IA;
const NICHO = "Smart Home Organization, Space-Saving Ideas & Practical Household Hacks";

function crearSlug(texto) {
  return texto
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') + '-' + Date.now().toString().slice(-4);
}

async function run() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !TOKEN_IA) {
    throw new Error("Faltan variables de entorno: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o MI_TOKEN_IA");
  }

  // 1. Obtener últimos 25 títulos para evitar duplicados (REST API de Supabase)
  const resExistentes = await fetch(
    `${SUPABASE_URL}/rest/v1/articulos?select=titulo&order=creado_at.desc&limit=25`,
    {
      headers: {
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`
      }
    }
  );

  const existentes = resExistentes.ok ? await resExistentes.json() : [];
  const listaEvitar = Array.isArray(existentes)
    ? existentes.map(a => a.titulo).join(' | ')
    : '';

  // 2. Pedir artículo estructurado en JSON a GitHub Models
  const prompt = `You are a viral lifestyle & home editor. Write 1 original, highly engaging, practical listicle article in English about: ${NICHO}.
Do NOT repeat any of these existing titles: [${listaEvitar}].
Return ONLY valid JSON with these exact keys:
{
  "titulo": "Catchy curiosity-driven title (max 70 chars)",
  "categoria": "Short category name (e.g. Kitchen, Small Spaces, Cleaning)",
  "resumen": "2-sentence compelling summary for social media and previews",
  "contenido_html": "Well-structured HTML using <h2>, <p>, and <ul><li> tags, at least 650 words, helpful tips, no <html> or <body> tags"
}`;

  const resIA = await fetch('https://models.github.ai/inference/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${TOKEN_IA}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: 'openai/gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' }
    })
  });

  const rawBody = await resIA.text();
  if (!resIA.ok) {
    throw new Error(`Error de IA (${resIA.status}): ${rawBody}`);
  }

  let jsonIA;
  try {
    jsonIA = JSON.parse(rawBody);
  } catch {
    throw new Error(`La IA no devolvió JSON válido. Respuesta (${resIA.status}): ${rawBody}`);
  }

  const rawText = jsonIA.choices?.[0]?.message?.content;
  if (!rawText) {
    throw new Error("Respuesta inesperada de la IA: " + JSON.stringify(jsonIA));
  }

  const articulo = JSON.parse(rawText);
  const slug = crearSlug(articulo.titulo);
  const seed = encodeURIComponent(articulo.categoria.toLowerCase());
  const imagen_url = `https://picsum.photos/seed/${seed}-${Date.now()}/1200/675`;

  // 3. Insertar artículo en Supabase vía REST API
  const resInsert = await fetch(`${SUPABASE_URL}/rest/v1/articulos`, {
    method: 'POST',
    headers: {
      'apikey': SUPABASE_SERVICE_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=minimal'
    },
    body: JSON.stringify({
      slug,
      titulo: articulo.titulo,
      categoria: articulo.categoria,
      resumen: articulo.resumen,
      contenido_html: articulo.contenido_html,
      imagen_url
    })
  });

  if (!resInsert.ok) {
    const errText = await resInsert.text();
    throw new Error(`Error al insertar en Supabase (${resInsert.status}): ${errText}`);
  }

  console.log("Artículo publicado con éxito:", articulo.titulo);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
