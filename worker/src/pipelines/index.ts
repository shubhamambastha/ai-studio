import type { PipelineDef } from '../pipeline.js';
import { instagram } from './instagram.js';
import { product } from './product.js';
import { competitorIdeas, youtube } from './youtube.js';

export const PIPELINES: Record<string, PipelineDef> = { [youtube.name]: youtube, [competitorIdeas.name]: competitorIdeas, [product.name]: product, [instagram.name]: instagram };
