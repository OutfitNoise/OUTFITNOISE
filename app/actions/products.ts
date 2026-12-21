"use server";
import { z } from "zod";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { rejectProducts } from "@/lib/server/product-search";

export async function rejectProductsAction(searchId: string) {
  await withUserTransaction((tx) => rejectProducts(tx, z.uuid().parse(searchId)));
}
