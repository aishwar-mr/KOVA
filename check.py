# Every local link, asset and #anchor in the HTML must resolve.
import re, pathlib
root = pathlib.Path(__file__).parent
for page in (root / "index.html", root / "app/index.html"):
    html = page.read_text()
    for url in re.findall(r'(?:href|src)="([^"]+)"', html):
        if url.startswith("https://"):
            continue
        assert not url.startswith("/"), f"{page}: absolute path {url} breaks on GitHub Pages"
        if url.startswith("#"):
            assert f'id="{url[1:]}"' in html, f"{page}: missing anchor {url}"
        else:
            assert (page.parent / url).exists(), f"{page}: missing file {url}"
print("links ok")
