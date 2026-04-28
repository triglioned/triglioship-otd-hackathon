import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Order } from '../engine/src/types';
import { SEED_ORDERS } from './samples/seed';

let cached: Order[] | null = null;

export function loadOrders(): Order[] {
  if (cached !== null) return cached;
  const generatedPath = path.resolve(process.cwd(), 'data', 'samples', 'orders.json');
  if (fs.existsSync(generatedPath)) {
    const raw = fs.readFileSync(generatedPath, 'utf-8');
    cached = JSON.parse(raw) as Order[];
    return cached;
  }
  cached = SEED_ORDERS;
  return cached;
}

export function reloadOrders(): Order[] {
  cached = null;
  return loadOrders();
}
