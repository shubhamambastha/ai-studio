import type { PipelineDef } from '../pipeline.js';
import { product } from './product.js';
import { youtube } from './youtube.js';

export const PIPELINES: Record<string, PipelineDef> = { [youtube.name]: youtube, [product.name]: product };
