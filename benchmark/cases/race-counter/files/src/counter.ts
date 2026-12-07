let total = 0;

export async function add(amount: number) {
  const current = total;
  await save();
  total = current + amount;
}

async function save() {
  await new Promise((resolve) => setTimeout(resolve, 10));
}
