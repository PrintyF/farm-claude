import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import type { Population, MapConfig, NNConfig } from '../../../../shared/types';

export interface PopulationWithCount extends Population {
  generationCount: number;
}

export interface CreatePopulationDto {
  name: string;
  unitCount: number;
  rayCount: number;
  simDuration: number;
  tickRate: number;
  mutationRate: number;
  reproductionRate: number;
  nnConfig: NNConfig;
  mapConfig: MapConfig;
  fitnessType: string;
}

const API = 'http://localhost:3000/api';

@Injectable({ providedIn: 'root' })
export class PopulationService {
  private http = inject(HttpClient);

  list() {
    return this.http.get<PopulationWithCount[]>(`${API}/populations`);
  }

  get(id: string) {
    return this.http.get<Population>(`${API}/populations/${id}`);
  }

  create(dto: CreatePopulationDto) {
    return this.http.post<Population>(`${API}/populations`, dto);
  }

  delete(id: string) {
    return this.http.delete<{ ok: boolean }>(`${API}/populations/${id}`);
  }
}
