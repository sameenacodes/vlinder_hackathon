import 'dotenv/config';
import app from './app.js';

const PORT = Number(process.env.PORT || 5000);

app.listen(PORT, () => {
  console.log(`PaisaProof Backend API running on http://localhost:${PORT}`);
  console.log(`LLM Provider: ${process.env.LLM_PROVIDER || 'demo'}`);
});
