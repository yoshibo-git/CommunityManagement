import Link from 'next/link';

export default function NotFound() {
  return <section className="container not-found recovery-page" aria-labelledby="not-found-title"><h1 id="not-found-title">Trang bạn tìm hiện không tồn tại</h1><p>Kiểm tra lại đường dẫn hoặc trở về trang chủ.</p><Link href="/" className="button button-primary">Về trang chủ</Link></section>;
}
