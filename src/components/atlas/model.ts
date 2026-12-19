export interface AtlasImage {
  image_path: string;
  width: number;
  height: number;
}

export type Point = { u: number; v: number };
export type Draft = Point & { id?: number; name: string; description: string };
export type Place = Draft & {
  id: number;
  status: 'pending' | 'approved' | 'rejected';
  created_by: string | null;
  creator: { minecraft_nick: string } | null;
};

export const bucket = 'civil-atlas';
export const labels = { pending: 'На проверке', approved: 'Опубликована', rejected: 'Отклонена' };
