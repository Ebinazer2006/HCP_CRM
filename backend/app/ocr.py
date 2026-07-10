import pytesseract
from PIL import Image
import io

# If Tesseract isn't on your system PATH (common on Windows), uncomment and set
# the actual install path, e.g.:
# pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

MAX_DIMENSION = 2000  # cap width/height so large phone photos don't take forever


def extract_text_from_image(file_bytes: bytes) -> str:
    """Runs Tesseract OCR on an uploaded image and returns the raw extracted text."""
    image = Image.open(io.BytesIO(file_bytes))
    if image.mode != "RGB":
        image = image.convert("RGB")

    if max(image.size) > MAX_DIMENSION:
        ratio = MAX_DIMENSION / max(image.size)
        new_size = (int(image.width * ratio), int(image.height * ratio))
        image = image.resize(new_size, Image.LANCZOS)

    text = pytesseract.image_to_string(image)
    return text.strip()
