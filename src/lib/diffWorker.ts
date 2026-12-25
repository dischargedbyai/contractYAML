import { computeSemanticDiff, type SemanticDiffResult } from './semanticDiff';

export interface DiffWorkerRequest {
  id: number;
  baseYaml: string;
  targetYaml: string;
}

export interface DiffWorkerResponse {
  id: number;
  result: SemanticDiffResult;
}

self.onmessage = (event: MessageEvent<DiffWorkerRequest>) => {
  const { id, baseYaml, targetYaml } = event.data;
  const result = computeSemanticDiff(baseYaml, targetYaml);
  const response: DiffWorkerResponse = { id, result };
  self.postMessage(response);
};
