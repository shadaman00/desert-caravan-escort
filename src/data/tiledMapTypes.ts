export interface TiledProperty {
  readonly name: string;
  readonly type?: string;
  readonly value: string | number | boolean;
}

export interface TiledTileLayer {
  readonly id: number;
  readonly name: string;
  readonly type: 'tilelayer';
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly opacity: number;
  readonly data: readonly number[];
}

export interface TiledObject {
  readonly id: number;
  readonly name: string;
  readonly type?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation?: number;
  readonly visible?: boolean;
  readonly point?: boolean;
  readonly properties?: readonly TiledProperty[];
}

export interface TiledObjectLayer {
  readonly id: number;
  readonly name: string;
  readonly type: 'objectgroup';
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly opacity: number;
  readonly draworder?: string;
  readonly objects: readonly TiledObject[];
}

export type TiledLayer = TiledTileLayer | TiledObjectLayer;

export interface TiledTileset {
  readonly firstgid: number;
  readonly name?: string;
  readonly source?: string;
  readonly image?: string;
  readonly imagewidth?: number;
  readonly imageheight?: number;
  readonly tilewidth?: number;
  readonly tileheight?: number;
  readonly columns?: number;
  readonly tilecount?: number;
  readonly margin?: number;
  readonly spacing?: number;
}

export interface TiledMapData {
  readonly width: number;
  readonly height: number;
  readonly tilewidth: number;
  readonly tileheight: number;
  readonly orientation?: string;
  readonly renderorder?: string;
  readonly infinite?: boolean;
  readonly backgroundcolor?: string;
  readonly layers: readonly TiledLayer[];
  readonly tilesets: readonly TiledTileset[];
}

export function isTiledMapData(value: unknown): value is TiledMapData {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.width === 'number' &&
    candidate.width > 0 &&
    typeof candidate.height === 'number' &&
    candidate.height > 0 &&
    typeof candidate.tilewidth === 'number' &&
    candidate.tilewidth > 0 &&
    typeof candidate.tileheight === 'number' &&
    candidate.tileheight > 0 &&
    Array.isArray(candidate.layers) &&
    Array.isArray(candidate.tilesets)
  );
}
