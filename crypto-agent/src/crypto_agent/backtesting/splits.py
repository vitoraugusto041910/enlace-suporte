def chronological_split(frame, development_fraction: float = .7):
    if not 0 < development_fraction < 1: raise ValueError("development_fraction deve estar entre 0 e 1")
    boundary = int(len(frame) * development_fraction)
    return frame.iloc[:boundary].copy(), frame.iloc[boundary:].copy()
