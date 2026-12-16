export const formatMoney = (n: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);

export const draftKey = (productId: string) => `pc:draft:${productId}`;
