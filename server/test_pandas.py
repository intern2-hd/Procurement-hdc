import pandas as pd
from io import BytesIO

data = [["A", "B"], [1, {"prid": 1, "remarks": "-"}] ]
df = pd.DataFrame(data)

output = BytesIO()
try:
    with pd.ExcelWriter(output, engine="xlsxwriter") as writer:
        df.to_excel(writer, index=False, sheet_name="test")
    print("Success")
except Exception as e:
    print(f"Error: {e}")
