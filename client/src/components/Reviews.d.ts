import type { FC } from 'react';

export interface ReviewsProps {
  productId?: string | number;
  productName?: string;
  products?: any[];
  user?: Record<string, any> | null;
  onShowToast?: (msg: string) => void;
  onReviewSubmitted?: () => void;
  compact?: boolean;
}

export const Reviews: FC<ReviewsProps>;
