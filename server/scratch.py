def test_theo_sum():
    # bom: A -> B (qpu=1), B -> C (qpu=1)
    bom_dict = {
        'A': [{'component_id': 'B', 'qty_per_unit': 1.0}],
        'B': [{'component_id': 'C', 'qty_per_unit': 1.0}]
    }
    actual_map = {
        'B': 0.0,
        'C': 1.0
    }
    
    def get_theo_sum(p_id, parent_qty_to_make, visited=None):
        if visited is None:
            visited = set()
        if p_id in visited:
            return 0
        visited.add(p_id)
        t_sum = 0
        for bom in bom_dict.get(p_id, []):
            qpu = bom.get('qty_per_unit', 1.0)
            theoretical = qpu * parent_qty_to_make
            actual_used = actual_map.get(bom['component_id'], 0.0)
            
            if bom['component_id'] in bom_dict:
                shortfall = max(0.0, float(theoretical) - float(actual_used))
                t_sum += (theoretical - shortfall)
                t_sum += get_theo_sum(bom['component_id'], shortfall, visited.copy())
            else:
                t_sum += theoretical
        return t_sum

    print(get_theo_sum('A', 1.0))

test_theo_sum()
