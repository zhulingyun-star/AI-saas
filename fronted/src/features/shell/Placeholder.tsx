import { Link } from 'react-router-dom';

export default function Placeholder({ title, description }: { title: string; description: string }) {
  return <section className="f1-placeholder"><span className="f1-eyebrow">光影云工作台</span><h1>{title}</h1><p>{description}</p><Link to="/" className="f1-secondary">返回首页</Link></section>;
}
