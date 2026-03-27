import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { switchMap } from 'rxjs';
import type { GenerationMeta, TickBlob, UnitWeightsBlob } from '../../../../shared/types';

const API = 'http://localhost:3000/api';

@Injectable({ providedIn: 'root' })
export class GenerationService {
  private http = inject(HttpClient);

  list(populationId: string) {
    return this.http.get<GenerationMeta[]>(`${API}/populations/${populationId}/generations`);
  }

  runNew(populationId: string) {
    return this.http.post<GenerationMeta>(`${API}/populations/${populationId}/generations`, {});
  }

  getReplay(generationId: string) {
    return this.http.get(`${API}/generations/${generationId}/replay`, {
      responseType: 'arraybuffer',
    }).pipe(
      switchMap(buffer => this.decompress<TickBlob>(buffer)),
    );
  }

  getUnitWeights(generationId: string) {
    return this.http.get(`${API}/generations/${generationId}/unit-weights`, {
      responseType: 'arraybuffer',
    }).pipe(
      switchMap(buffer => this.decompress<UnitWeightsBlob>(buffer)),
    );
  }

  private async decompress<T>(buffer: ArrayBuffer): Promise<T> {
    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    writer.write(new Uint8Array(buffer));
    writer.close();
    const text = await new Response(ds.readable).text();
    return JSON.parse(text) as T;
  }
}
