import logo from '../assets/logo.svg'

export default function Brand({ href }) {
  return (
    <a className="brand" href={href}>
      <img src={logo} alt="" />
      <span>Karbon<span>Shunya</span></span>
    </a>
  )
}
