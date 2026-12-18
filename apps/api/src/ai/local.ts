// Open-source models that run inside the API process. They are free, need no
// account, and no text leaves the server. Each is downloaded once, on first use.
import { createWriteStream } from 'node:fs';
import { mkdir, rename, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline as pipe } from 'node:stream/promises';
import type { Tensor, TranslationPipeline } from '@huggingface/transformers';
import type { Language } from '@frame/contracts';
import type { Config } from '../config.js';
export interface LocalModels {
  // One vector per text. Texts with similar meanings get similar vectors.
  embed(texts: string[]): Promise<number[][]>;
  translate(texts: string[], language: Language): Promise<string[]>;
}
interface Source {
  repo: string;
  // Pinned, so a changed model is never picked up unreviewed.
  revision: string;
  weights: string[];
}
const embedder: Source = {
  repo: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2',
  revision: '2c4055b12046f11709e9df2c122e59ffbdc2f900',
  weights: ['onnx/model_quantized.onnx'],
};
const translation = (language: string, revision: string): Source => ({
  repo: `Xenova/opus-mt-en-${language}`,
  revision,
  weights: [
    'generation_config.json',
    'onnx/encoder_model_quantized.onnx',
    'onnx/decoder_model_merged_quantized.onnx',
  ],
});
const translators: Record<Language, Source> = {
  ar: translation('ar', '034a684356c19021a187cda4d7f823298b913921'),
  fr: translation('fr', '28726206f80896b90035bd99cccd5cc1e151f916'),
  es: translation('es', '4b002a4c7edd54a7ced58877258b87f7efd3f892'),
  de: translation('de', '1ca130c44c4c5441ef16d48aae521a424ab644f7'),
};
// The Arabic model covers several dialects. This token (">>ara<<") selects the
// standard one; the tokenizer would split it up if it were written as text.
const standardArabic = 4n;
const sizeOf = (path: string) =>
  stat(path).then(
    (file) => file.size,
    () => 0,
  );
// Continues where a dropped connection stopped; the files are large.
async function download(url: string, path: string) {
  if (await sizeOf(path)) return;
  const part = `${path}.part`;
  await mkdir(dirname(path), { recursive: true });
  for (let attempt = 1; ; attempt++)
    try {
      const done = await sizeOf(part);
      const response = await fetch(url, {
        headers: done ? { Range: `bytes=${done}-` } : {},
      });
      // 416: the partial file was already complete.
      if (response.status !== 416) {
        if (!response.ok || !response.body)
          throw new Error(`Model download failed: ${response.status}`);
        await pipe(
          Readable.fromWeb(response.body as never),
          createWriteStream(part, {
            flags: response.status === 206 ? 'a' : 'w',
          }),
        );
      }
      return await rename(part, path);
    } catch (error) {
      if (attempt === 20) throw error;
      await new Promise((done) => setTimeout(done, 1000));
    }
}
export function localModels(config: Pick<Config, 'MODEL_DIR'>): LocalModels {
  const directory = resolve(config.MODEL_DIR);
  const loaded = new Map<string, Promise<unknown>>();
  // One run at a time: the models already use every processor core.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>) => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };
  async function open(
    task: 'feature-extraction' | 'translation',
    { repo, revision, weights }: Source,
  ) {
    for (const file of [
      'config.json',
      'tokenizer.json',
      'tokenizer_config.json',
      ...weights,
    ])
      await download(
        `https://huggingface.co/${repo}/resolve/${revision}/${file}`,
        join(directory, repo, file),
      );
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowRemoteModels = false;
    env.localModelPath = directory;
    return pipeline(task, repo, { dtype: 'q8' });
  }
  function load<T>(task: 'feature-extraction' | 'translation', source: Source) {
    let model = loaded.get(source.repo);
    if (!model) {
      model = open(task, source);
      loaded.set(source.repo, model);
      // A failed download is tried again on the next request.
      model.catch(() => loaded.delete(source.repo));
    }
    return model as Promise<T>;
  }
  return {
    async embed(texts) {
      const model = await load<
        (texts: string[], options: object) => Promise<{ tolist(): number[][] }>
      >('feature-extraction', embedder);
      const vectors: number[][] = [];
      for (let i = 0; i < texts.length; i += 32)
        vectors.push(
          ...(
            await inTurn(() =>
              model(texts.slice(i, i + 32), {
                pooling: 'mean',
                normalize: true,
              }),
            )
          ).tolist(),
        );
      return vectors;
    },
    async translate(texts, language) {
      const { model, tokenizer } = await load<TranslationPipeline>(
        'translation',
        translators[language],
      );
      const { Tensor } = await import('@huggingface/transformers');
      const results: string[] = [];
      for (const text of texts) {
        const ids = [
          ...(language === 'ar' ? [standardArabic] : []),
          ...(tokenizer(text).input_ids as Tensor).tolist().flat(),
        ] as bigint[];
        const shape = [1, ids.length];
        const output = await inTurn(() =>
          model.generate({
            input_ids: new Tensor('int64', BigInt64Array.from(ids), shape),
            attention_mask: new Tensor(
              'int64',
              new BigInt64Array(ids.length).fill(1n),
              shape,
            ),
            max_new_tokens: Math.min(400, ids.length * 3 + 20),
          } as never),
        );
        results.push(
          tokenizer.batch_decode(output as Tensor, {
            skip_special_tokens: true,
          })[0]!,
        );
      }
      return results;
    },
  };
}
