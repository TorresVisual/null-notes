# con2026_02_Number_Representation

## coarse (7)

- **Positional number systems** (7, 8, 9): A number system with base b uses b distinct symbols, and each digit's value is its symbol times b raised to its position, with positions to the right of the point giving negative exponents.
- **Binary and hexadecimal representation** (9, 10, 13, 14, 39, 40): Binary (base 2) and hexadecimal (base 16) notations represent bit patterns, where each group of four bits maps to one hex digit and rational binary values use negative powers of two to the right of the binary point. _needs: Positional number systems_
- **Unsigned and signed integer representation** (11, 15, 16, 17, 18, 19, 20, 21, 22): With n bits, unsigned numbers cover 0 to 2^n - 1, while two's complement signed numbers use the most significant bit to indicate the sign, with the negative half of the range arranged counterclockwise from the positive half. _needs: Binary and hexadecimal representation_
- **Two's complement negation and arithmetic** (23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34): Negation is done by inverting all bits and adding one, and subtraction a - b is computed as adding the two's complement of b, with overflow and underflow occurring when the result leaves the representable interval. _needs: Unsigned and signed integer representation_
- **Sign extension** (36, 37, 38): When signed values of different bit widths are combined, the MSB of the shorter value is replicated into the new higher positions so that arithmetic remains correct. _needs: Two's complement negation and arithmetic_
- **Signed fixed-point rational numbers** (39, 40, 41, 42, 43, 44, 45, 46, 47, 48): Signed rational numbers are represented in two's complement with a binary point, where dividing by the base is done by shifting the binary point, and arithmetic shift right preserves the sign while logic shift right fills in zero. _needs: Two's complement negation and arithmetic; Binary and hexadecimal representation_
- **Binary adder circuits** (49, 50, 51, 52, 53, 54, 55): Addition is built from a full adder per bit position that takes a_i, b_i and carry-in c_(i-1) and produces sum s_i and carry-out c_i, and a subtractor is an adder with the two's complement of the second operand. _needs: Two's complement negation and arithmetic; Sign extension_

## medium (17)

- **Positional number system** (6, 8): A number system with base b that uses b different symbols, where each digit's value depends on its position as a power of b.
- **Binary number representation** (7, 9): Base-2 positional system with two symbols 0 and 1, where n positions give 2^n possible values. _needs: Positional number system_
- **Conversion of binary to decimal** (9): Computing a decimal value from binary digits by summing each bit times its power of two, e.g. (1011)2 = 1*2^3 + 0*2^2 + 1*2^1 + 1*2^0. _needs: Binary number representation_
- **Rational numbers in binary** (39, 40): Representing fractions in base 2 by placing digits to the right of the binary point with weights 2^-1, 2^-2, 2^-3, and so on. _needs: Binary number representation_
- **Unsigned number interpretation** (11, 12): Interpreting an n-bit binary pattern as a non-negative integer ranging from 0 to 2^n - 1, arranged on a circle where adding a constant moves clockwise. _needs: Binary number representation_
- **Hexadecimal number representation** (13, 14): Base-16 abbreviation of binary where each group of four bits is written as one hex digit (0-9, A-F). _needs: Binary number representation_
- **Two's complement representation** (16, 17, 18, 22, 23): Signed binary representation in which the most significant bit indicates whether the number is negative, and negation is done by inverting all bits and adding 1. _needs: Unsigned number interpretation_
- **Negation via two's complement** (23, 24): Computing the negative of a value by inverting all bits (one's complement) and adding 1, which works in both directions. _needs: Two's complement representation_
- **Subtraction as addition of two's complement** (25, 26, 27, 28, 29, 30, 31, 32): Computing A - B by adding the two's complement of B to A. _needs: Negation via two's complement_
- **Overflow** (33): An error that occurs when the result of a signed addition leaves the representable interval, e.g. (+3)+(+6) = (-7) in 4-bit two's complement. _needs: Two's complement representation_
- **Underflow** (34): An error that occurs when the result of a signed addition falls below the representable interval, e.g. (-3)+(-6) = (+7) in 4-bit two's complement. _needs: Two's complement representation_
- **Sign extension** (36, 37, 38): Replicating the MSB of a shorter signed value to fill the larger bit width so that arithmetic yields correct results. _needs: Two's complement representation_
- **Fixed-point two's complement with fractions** (41, 44, 45, 46): Two's complement applied to binary fractions, where the binary point is kept at a fixed position and the interval becomes [-1, +7/8] for 4 bits with 3 fractional bits. _needs: Rational numbers in binary; Two's complement representation_
- **Arithmetic shift right (division by the base)** (48): Shifting bits right by one position divides by the base, where ASR duplicates the MSB and LSR fills the MSB with 0. _needs: Two's complement representation; Binary number representation_
- **Full adder** (51, 52, 53): A combinational circuit with inputs a_i, b_i, and carry-in c_(i-1) that produces sum s_i and carry-out c_i, following the truth table of binary addition. _needs: Binary number representation_
- **Schoolbook addition method** (50, 54): Adding binary numbers bit by bit from least significant bit, carrying to the next position, where the same action is performed at each bit position. _needs: Full adder_
- **Adder and subtractor in SystemVerilog** (55): In SystemVerilog, the + operator creates an adder of the required size and the - operator computes the two's complement of the second operand and builds an adder. _needs: Schoolbook addition method; Subtraction as addition of two's complement_

## fine (54)

- **Information representation need** (2): Combinational circuits compute logic functions on N input wires and M output wires, so a shared agreement on how to represent data (numbers, text, pictures, audio, video, executables) is needed.
- **Decimal number system** (7): Decimal numbers use ten symbols (0 to 9), and with n positions there are 10^n possible different values.
- **Positional number system with base b** (8): A positional number system with base b uses b different symbols, and each digit's value is its symbol times b raised to its position's exponent.
- **Positional weights of decimal digits** (8): In the decimal system the position weights are ..., 10^3 (thousands), 10^2 (hundreds), 10^1 (tens), 10^0 (ones), 10^-1 (tenths), 10^-2 (hundredths). _needs: Positional number system with base b_
- **Decimal value expansion** (8): A decimal number is evaluated by summing each digit times its power of ten, e.g. 2345 = 2*10^3 + 3*10^2 + 4*10^1 + 5*10^0. _needs: Positional weights of decimal digits_
- **Binary number system** (9): Base 2 uses two symbols (0 and 1), and with n positions there are 2^n possible different values. _needs: Positional number system with base b_
- **Binary positional weights** (9): In base 2 the position weights are ..., 2^-2 (quarters), 2^-1 (halves), 2^0 (ones), 2^1 (twos), 2^2 (fours), 2^3 (eights). _needs: Binary number system_
- **Binary to decimal conversion** (9): A binary number is converted by summing each bit times its power of two, e.g. (1011)2 = 1*2^3 + 0*2^2 + 1*2^1 + 1*2^0 = 11. _needs: Binary positional weights_
- **Fractional binary conversion** (9): Binary fractions are evaluated with negative powers of two, e.g. (011.01101)2 = 2 + 1 + 1/4 + 1/8 + 1/32. _needs: Binary positional weights_
- **Unsigned 4-bit interpretation** (10, 11): A 4-bit pattern read as an unsigned number takes values 0 to 15, arranged on a circle in ascending order clockwise. _needs: Binary number system_
- **Unsigned binary addition on circle** (12): Adding a constant to an unsigned value corresponds to moving clockwise on the 4-bit circle by that many positions, e.g. 3 + 5 = 8 and 13 + 5 = 2 modulo 16. _needs: Unsigned 4-bit interpretation_
- **Unsigned binary addition with carry** (12): Unsigned binary addition proceeds bit by bit from the least significant bit with carries, e.g. 0101 + 0011 = 1000. _needs: Unsigned 4-bit interpretation_
- **Hexadecimal number system** (13): Hexadecimal uses sixteen symbols 0-9 and A-F, where A=10, B=11, C=12, D=13, E=14, F=15, used as a shorthand for binary. _needs: Binary number system_
- **Binary to hexadecimal translation** (14): A binary number is translated to hexadecimal by grouping its bits into nibbles of four and replacing each group with one hex digit, e.g. 1011110000110101 = BC35. _needs: Hexadecimal number system_
- **Hexadecimal notation prefixes** (14): Hexadecimal values can be written as 0xBC35, (BC35)16, or 16'h BC35. _needs: Hexadecimal number system_
- **Negative number representation need** (15): The 4-bit unsigned interpretation cannot represent negative numbers, so an additional convention is required. _needs: Unsigned 4-bit interpretation_
- **Counting in the negative direction** (16, 17): On the 4-bit circle one can assign the values 0, +1, ..., +7 clockwise and -1, -2, ..., -8 counterclockwise from 0. _needs: Unsigned 4-bit interpretation_
- **Two's complement range** (17, 21, 22): A 4-bit two's complement representation covers the interval -8 to +7, with positive and negative halves. _needs: Counting in the negative direction_
- **MSB as sign indicator** (18, 19, 20): In two's complement the most significant bit indicates whether the number is negative (MSB 1) or non-negative (MSB 0), though it is not a sign bit in the traditional sign-magnitude sense. _needs: Two's complement range_
- **One's complement** (23, 24): The one's complement of a value is obtained by inverting all of its bits.
- **Two's complement negation** (23): The two's complement of a value is computed by inverting all bits and then adding 1, which negates the value; e.g. +5 = 0101 gives -5 = 1011. _needs: One's complement_
- **Two's complement works both ways** (24): Applying two's complement to a negative value yields its positive counterpart, e.g. -3 = 1101 gives +3 = 0011. _needs: Two's complement negation_
- **Subtraction as addition** (26): Subtraction is performed as addition: a - b is computed as a + (two's complement of b). _needs: Two's complement negation_
- **Subtraction worked example** (27, 28, 29, 30, 31, 32): In 4-bit arithmetic, (+3) + (-5) = 0011 + 1011 = 1110 = -2. _needs: Subtraction as addition_
- **Subtraction as counterclockwise movement** (32): Subtracting 5 corresponds to moving counterclockwise by 5 positions on the 4-bit circle. _needs: Subtraction as addition_
- **Overflow** (33): Overflow occurs when a result leaves the representable interval, e.g. (+3) + (+6) = 0011 + 0110 = 1001 = -7 in 4-bit two's complement. _needs: Two's complement range_
- **Underflow** (34): Underflow occurs when a result falls below the representable interval, e.g. (-3) + (-6) = 1101 + 1010 = 0111 = +7 with the carry bit dropped in a 4-bit world. _needs: Two's complement range_
- **Bit width dependence** (34, 35): Arithmetic results depend on the bit width (4-bit, 32-bit, 64-bit) and only the lowest bits are kept, so a carry out of the MSB is discarded. _needs: Overflow_
- **Sign extension** (36, 38): Sign extension replicates the MSB of a shorter signed value until it reaches the bit width of the larger value so that arithmetic is correct. _needs: MSB as sign indicator_
- **Incorrect zero extension of negative value** (37): Zero-extending a negative 8-bit value to 16 bits before adding gives an incorrect result, e.g. 7 + (-1) becomes 262 decimal (00000001 00000110). _needs: Sign extension_
- **Correct sign extension example** (38): Sign extending -1 (11111111) to 16 bits gives 11111111 11111111, so 7 + (-1) = 6 = 00000000 00000110. _needs: Sign extension_
- **Rational decimal places** (39): Decimal places right of the point have weights 10^-1 (tenths), 10^-2 (hundredths), 10^-3 (thousandths), and multiplying by 10^4 shifts the point to give an integer, e.g. 0.1234 times 10^4 = 1234. _needs: Decimal value expansion_
- **Rational binary places** (40): Binary places right of the point have weights 2^-1 (halves), 2^-2 (quarters), 2^-3 (eighths). _needs: Fractional binary conversion_
- **Binary fraction conversion example** (40): (0.1101)2 = 1/2 + 1/4 + 1/16 = 13/16, and multiplying by 2^4 gives (1101)2 = 13. _needs: Rational binary places_
- **Signed fixed-point format** (41, 45, 46, 47): A signed rational number in binary can use the same two's complement circle with a binary point, so the 4-bit pattern 1.011 represents -5/8. _needs: Two's complement range; Rational binary places_
- **Division by 2 in signed format** (42): Dividing a signed value by 2 moves the binary point one position left, so the representable interval shifts to [-4, +3.5] in value terms and gaining one fractional bit. _needs: Signed fixed-point format_
- **Division by 4 and 8 in signed format** (43, 44, 45): Dividing by 4 or 8 further adds fractional bits to the signed representation; the representable interval becomes [-1, +7/8] for 1.xxx with three fractional bits. _needs: Division by 2 in signed format_
- **Interval for three fractional bits** (45): The interval of the signed fixed-point number with one integer bit and three fractional bits is [-1, +7/8]. _needs: Division by 4 and 8 in signed format_
- **Limit of fractional division** (46): You cannot divide by 16 with this format since at least one bit must remain left of the binary point. _needs: Signed fixed-point format_
- **Two's complement of fractional value** (47): The two's complement of -5/8 (1.011) is computed by inverting to 0.100, adding 1 to get 0.101 = +5/8. _needs: Two's complement negation; Signed fixed-point format_
- **Shift as scaling** (47): Multiplying by 2^3 shifts the binary point right by 3 positions, so -5/8 becomes -5, the two's complement gives +5, and dividing by 2^3 gives +5/8. _needs: Two's complement of fractional value_
- **Division by the base via shift** (48): Shifting right by one position corresponds to dividing by the base. _needs: Positional number system with base b_
- **Arithmetic shift right** (48): Arithmetic shift right (ASR) shifts all bits right by one and duplicates the MSB. _needs: Division by the base via shift_
- **Logic shift right** (48): Logic shift right (LSR) shifts all bits right by one and fills the MSB with 0. _needs: Division by the base via shift_
- **Unsigned halving example** (48): Half of (0110)2 is (0011)2 under both ASR and LSR for unsigned values. _needs: Arithmetic shift right; Logic shift right_
- **Signed halving example** (48): Half of (-6)10 = (1010)2 under ASR gives (1101)2 = -3. _needs: Arithmetic shift right_
- **Negative numbers stay negative under ASR** (48): Negative numbers never become 0 under arithmetic shift right; (1111)2 stays (1111)2 regardless of the shift count. _needs: Arithmetic shift right_
- **Schoolbook addition method** (50): Schoolbook addition adds numbers bit by bit with carries, e.g. 5 + 9 = 0101 + 1001 = 1110 = 14. _needs: Unsigned binary addition with carry_
- **Identical action per bit position** (50, 51): The schoolbook addition performs the same action at each bit position, which allows a circuit to be built from one repeated single-bit cell. _needs: Schoolbook addition method_
- **Full adder inputs and outputs** (51): A full adder for one bit position has inputs a_i, b_i, and carry-in c_(i-1), and outputs s_i and carry-out c_i. _needs: Identical action per bit position_
- **Full adder truth table** (52): A full adder outputs s=1 for an odd number of ones among a, b, cin and cout=1 when at least two inputs are 1 (e.g. a=1,b=1,cin=0 gives cout=1, s=0). _needs: Full adder inputs and outputs_
- **Ripple-carry construction** (54): A multi-bit adder is built by chaining full adders so that each carry-out feeds the carry-in of the next bit position (4-bit addition). _needs: Full adder truth table_
- **SystemVerilog plus operator** (55): In SystemVerilog a '+' operator automatically creates an adder of the necessary size. _needs: Ripple-carry construction_
- **SystemVerilog minus operator** (55): In SystemVerilog a '-' operator computes the two's complement of the second operand and builds an adder. _needs: SystemVerilog plus operator; Two's complement negation_
