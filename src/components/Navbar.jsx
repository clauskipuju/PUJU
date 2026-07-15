function Navbar() {
  return (
    <nav className="navbar">
      <div className="logo">
        🏠 <strong>PUJU</strong>
      </div>

      <div className="menu">
        <a href="/">Nyumbani</a>
        <a href="#">Tafuta Nyumba</a>
        <a href="#">Request</a>
        <a href="#">Chapisha</a>
        <a href="#">Kuhusu</a>
      </div>

      <div>
        <button>Ingia</button>
        <button>Jisajili</button>
      </div>
    </nav>
  );
}

export default Navbar;