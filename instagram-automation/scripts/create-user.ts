import { loadEnv } from "../src/lib/load-env";
loadEnv();

import readline from "node:readline/promises";
import { createUser, setUserPassword } from "../src/lib/auth";
import { getDb } from "../src/lib/db";

/**
 * Cria um usuário administrador.
 *   npm run user:create -- --email voce@empresa.com --name "Seu Nome"
 *   npm run user:create -- --email voce@empresa.com --reset   (redefine a senha)
 * A senha é pedida no terminal (ou via variável ADMIN_PASSWORD, para automação).
 */
function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  getDb();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const email = arg("email") ?? (await rl.question("E-mail: "));
  const reset = process.argv.includes("--reset");
  const name = reset ? "" : arg("name") ?? (await rl.question("Nome: "));
  const password = process.env.ADMIN_PASSWORD ?? (await rl.question("Senha (mín. 10 caracteres): "));
  rl.close();
  if (reset) {
    setUserPassword(email, password);
    console.log(`Senha de ${email} redefinida.`);
  } else {
    const u = createUser(email, name || email, password);
    console.log(`Usuário criado: #${u.id} ${u.email}`);
  }
}

main().catch((err) => {
  console.error("Erro:", err instanceof Error ? err.message : err);
  process.exit(1);
});
